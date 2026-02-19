/**
 * GET /api/chat?sessionId=...&conversationId=...&messages=...
 *
 * Durable endpoint: receives sessionId + conversationId + JSON-encoded messages
 * via query params, runs Claude + E2B tool-calling loop.
 * Each LLM call and code execution is a separate durable step for retry/memoization.
 *
 * The sandbox persists across messages in the same conversation. Variables, imports,
 * and data from previous executions remain available.
 *
 * NOTE: Inngest Durable Endpoints only support GET, so messages are passed as
 * a JSON-encoded query parameter.
 */

import { step } from "inngest";
import { inngest } from "@/inngest/client";
import { NextRequest } from "next/server";
import { generateText, tool } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";
import {
  createSession,
  emitProgress,
  getSandboxId,
  storeSandboxId,
} from "@/inngest/event-store";
import { executeInSandbox } from "@/inngest/execute-code";
import {
  createSandbox,
  isSearchEnabled,
  searchWithExa,
} from "@/inngest/mcp-client";
import { Sandbox } from "@e2b/code-interpreter";
import type { ExecutionResult, SearchResultItem } from "@/inngest/types";

function getSystemPrompt(searchEnabled: boolean): string {
  const today = new Date().toISOString().split("T")[0];
  return `You are an expert data analyst assistant. Today's date is ${today}. When the user asks a data question, you write Python code to fetch data from the web, analyze it, and create visualizations.

IMPORTANT: Your sandbox persists across the conversation. Variables, imports, and data from previous code executions are still available. You can build on previous results without re-fetching or re-defining data.

Guidelines for your Python code:
- Write self-contained scripts that fetch data from public APIs or generate sample data
- Use pandas for data manipulation and matplotlib for charts
- Always call plt.show() at the end to render charts
- Use plt.figure(figsize=(10, 6)) for readable chart sizes
- Add clear titles, labels, and formatting to charts
- Print key findings and statistics to stdout
- Handle errors gracefully with try/except
- For web requests, use the requests library (pre-installed)
- Common libraries available: pandas, matplotlib, numpy, requests, seaborn
- When fetching time-series data, always request the most recent data available up to today's date (${today})
- You can reference variables defined in earlier code executions — the sandbox state persists

When you receive execution results:
- If there's an error, analyze it and write corrected code
- If successful, provide a clear analysis of the results and charts
- Reference specific numbers and trends from the output
${
  searchEnabled
    ? `
You also have a web_search tool powered by Exa. Use it to find relevant data sources, APIs, or current information before writing code. For example:
- Search for "US GDP data API" to find endpoints to fetch in your Python code
- Search for recent events or statistics that aren't in your training data
- Combine search results with code execution: search first, then write code using the URLs/data you found`
    : ""
}

Always use the execute_python tool to run your analysis code. Do not just describe what code you would write — actually execute it.`;
}

const MAX_ITERATIONS = 5;

export const GET = inngest.endpoint(async (req: NextRequest) => {
  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId");
  const conversationId = url.searchParams.get("conversationId");
  const messagesParam = url.searchParams.get("messages");

  let messages: Array<{ role: "user" | "assistant"; content: string }> = [];
  if (messagesParam) {
    try {
      messages = JSON.parse(messagesParam);
    } catch {
      // ignore parse errors
    }
  }

  if (!sessionId || !conversationId || !messages.length) {
    return new Response(
      JSON.stringify({
        error: "sessionId, conversationId, and messages are required",
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  // Create session in the in-memory event store.
  // IMPORTANT: This MUST be outside step.run() because the in-memory store is
  // ephemeral. On Inngest replays, memoized steps are skipped — but the store
  // may have been wiped (hot reload, process restart). Running this on every
  // replay ensures the session always exists for emitProgress() calls.
  createSession(sessionId);

  emitProgress(sessionId, { type: "session-created" });
  emitProgress(sessionId, { type: "thinking" });

  // --- Sandbox lifecycle: create or reconnect ---
  // Runs outside step.run() so we keep the live Sandbox instance (with its
  // kernel connection). On Inngest replays this re-executes, but memoized
  // execute-code steps won't actually use the sandbox — only pending/retried
  // steps will, and they'll get a working instance.
  let sandbox: Sandbox;
  const existingId = getSandboxId(conversationId);
  if (existingId) {
    try {
      sandbox = await Sandbox.connect(existingId, {
        timeoutMs: 3_600_000,
      });
    } catch {
      // Sandbox expired or was killed — create a fresh one
      sandbox = await createSandbox();
      storeSandboxId(conversationId, sandbox.sandboxId);
    }
  } else {
    sandbox = await createSandbox();
    storeSandboxId(conversationId, sandbox.sandboxId);
  }

  const searchEnabled = isSearchEnabled();

  // Build conversation history for the AI
  const conversationMessages = messages.map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));

  // Tool-calling loop: Claude generates code → E2B executes → Claude analyzes.
  // Each LLM call and code execution is a separate durable step, so on replay
  // completed steps are memoized (skipped) and only the next pending step runs.
  let iteration = 0;
  let lastToolResult: string | null = null;
  let lastToolType: "execute_python" | "web_search" | null = null;
  let lastExecutionResult: ExecutionResult | null = null;
  let finalText = "";

  // Build tools object — conditionally include web_search
  const executePythonTool = tool({
    description:
      "Execute Python code in a sandboxed environment with internet access. Use this to fetch data, analyze it with pandas, and create matplotlib charts. The sandbox persists — variables from earlier executions are still available.",
    inputSchema: z.object({
      code: z.string().describe("The Python code to execute"),
    }),
  });

  const webSearchTool = tool({
    description:
      "Search the web for data, APIs, or current information using Exa. Returns titles, URLs, and snippets. Use this to find data sources before writing code.",
    inputSchema: z.object({
      query: z.string().describe("The search query"),
    }),
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const aiTools: Record<string, any> = { execute_python: executePythonTool };
  if (searchEnabled) {
    aiTools.web_search = webSearchTool;
  }

  while (iteration < MAX_ITERATIONS) {
    // Build messages for this iteration
    const iterMessages = [...conversationMessages];

    // Add context from previous tool result (if any)
    if (lastToolType === "execute_python" && lastExecutionResult) {
      if (lastExecutionResult.error) {
        iterMessages.push({
          role: "user" as const,
          content: `The previous code execution failed with this error:\n\`\`\`\n${lastExecutionResult.error}\n\`\`\`\n${lastExecutionResult.stderr ? `\nStderr:\n${lastExecutionResult.stderr}` : ""}\n\nPlease fix the code and try again.`,
        });
      } else {
        iterMessages.push({
          role: "user" as const,
          content: `The code executed successfully.\n\nStdout:\n\`\`\`\n${lastExecutionResult.stdout}\n\`\`\`\n${lastExecutionResult.charts.length > 0 ? `\n${lastExecutionResult.charts.length} chart(s) were generated and will be shown to the user.` : ""}\n\nPlease provide your analysis of the results. Do NOT call the execute_python tool again unless the user asks a follow-up question.`,
        });
      }
    } else if (lastToolType === "web_search" && lastToolResult) {
      iterMessages.push({
        role: "user" as const,
        content: `Web search results:\n${lastToolResult}\n\nUse these results to inform your analysis. You can now write Python code to fetch and analyze data from the URLs found, or search for more specific information.`,
      });
    }

    // LLM call as a durable step
    const llmResult = await step.run(`llm-call-${iteration}`, async () => {
      const result = await generateText({
        model: anthropic("claude-sonnet-4-5-20250929"),
        system: getSystemPrompt(searchEnabled),
        messages: iterMessages,
        tools: aiTools,
      });

      // Extract tool calls and text
      const toolCalls = result.steps.flatMap((s) => s.toolCalls);
      const textParts = result.steps.flatMap((s) => (s.text ? [s.text] : []));

      return {
        toolCalls: toolCalls.map((tc) => ({
          toolName: tc.toolName as string,
          input: tc.input as Record<string, string>,
        })),
        text: textParts.join("\n"),
      };
    });

    // If Claude returned text without a tool call, we're done
    if (llmResult.toolCalls.length === 0) {
      finalText = llmResult.text;
      emitProgress(sessionId, {
        type: "analysis",
        text: finalText,
        iteration,
      });
      break;
    }

    const toolCall = llmResult.toolCalls[0];

    if (toolCall.toolName === "execute_python") {
      // --- Execute Python code ---
      const code = toolCall.input.code;

      emitProgress(sessionId, {
        type: "code-generated",
        code,
        iteration,
      });
      emitProgress(sessionId, {
        type: "code-executing",
        iteration,
      });

      // Execute code in the persistent sandbox as a durable step
      const executionResult = await step.run(
        `execute-code-${iteration}`,
        async () => {
          return await executeInSandbox(code, sandbox);
        },
      );

      emitProgress(sessionId, {
        type: "code-result",
        stdout: executionResult.stdout,
        stderr: executionResult.stderr,
        charts: executionResult.charts,
        error: executionResult.error,
        iteration,
      });

      lastExecutionResult = executionResult;
      lastToolType = "execute_python";
      lastToolResult = null;
    } else if (toolCall.toolName === "web_search") {
      // --- Web search via Exa API ---
      const query = toolCall.input.query;

      emitProgress(sessionId, {
        type: "searching",
        query,
        iteration,
      });

      const searchResults = await step.run(
        `web-search-${iteration}`,
        async () => {
          return await searchWithExa(query);
        },
      );

      emitProgress(sessionId, {
        type: "search-result",
        searchResults,
        query,
        iteration,
      });

      // Format results as text for Claude's next iteration
      lastToolResult = searchResults
        .map(
          (r: SearchResultItem, i: number) =>
            `${i + 1}. **${r.title}**\n   URL: ${r.url}\n   ${r.snippet}`,
        )
        .join("\n\n");
      lastToolType = "web_search";
      lastExecutionResult = null;
    }

    iteration++;
  }

  // Handle loop exhaustion: if we exited without producing analysis text,
  // emit an error so the frontend doesn't show an empty message.
  if (!finalText && iteration >= MAX_ITERATIONS) {
    const errorMsg =
      "Reached maximum number of attempts without producing a final analysis. The last code execution results are shown above.";
    emitProgress(sessionId, {
      type: "error",
      error: errorMsg,
    });
    return new Response(
      JSON.stringify({ success: false, sessionId, error: errorMsg }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }

  // Emit completion — DON'T kill the sandbox, it persists for follow-up messages
  emitProgress(sessionId, {
    type: "complete",
    text: finalText,
  });

  return new Response(JSON.stringify({ success: true, sessionId }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
