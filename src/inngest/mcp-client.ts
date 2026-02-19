/**
 * Sandbox creation and web search via Exa API.
 *
 * NOTE: E2B's MCP gateway uses the "mcp-gateway" template which lacks the
 * Jupyter kernel (port 49999). The code-interpreter template doesn't override
 * defaultMcpTemplate, so passing `mcp` to Sandbox.create() breaks code
 * execution. We call the Exa REST API directly instead.
 */

import { Sandbox } from "@e2b/code-interpreter";
import type { SearchResultItem } from "./types";

const SANDBOX_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Check if web search is available (EXA_API_KEY is set).
 */
export function isSearchEnabled(): boolean {
  return !!process.env.EXA_API_KEY;
}

/**
 * Create a code-interpreter sandbox (no MCP — avoids template conflict).
 */
export async function createSandbox(): Promise<Sandbox> {
  return await Sandbox.create({
    timeoutMs: SANDBOX_TIMEOUT_MS,
  });
}

/**
 * Search the web using the Exa REST API directly.
 */
export async function searchWithExa(
  query: string
): Promise<SearchResultItem[]> {
  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) {
    throw new Error("EXA_API_KEY is not set");
  }

  const response = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      query,
      type: "neural",
      numResults: 10,
      contents: {
        text: { maxCharacters: 300 },
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Exa API error (${response.status}): ${text}`);
  }

  const data = await response.json();

  const results: SearchResultItem[] = [];
  if (data.results && Array.isArray(data.results)) {
    for (const entry of data.results) {
      results.push({
        title: entry.title || "",
        url: entry.url || "",
        snippet: entry.text || entry.snippet || "",
      });
    }
  }

  return results;
}
