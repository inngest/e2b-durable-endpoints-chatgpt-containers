/**
 * E2B sandbox wrapper for executing Python code.
 * Accepts an existing sandbox instance for reuse across a conversation.
 */

import { Sandbox } from "@e2b/code-interpreter";
import type { ExecutionResult } from "./types";

export async function executeInSandbox(
  code: string,
  sandbox: Sandbox
): Promise<ExecutionResult> {
  const execution = await sandbox.runCode(code, {
    timeoutMs: 60 * 1000, // 60s code execution timeout
  });

  const charts: string[] = [];
  for (const result of execution.results) {
    if (result.png) {
      charts.push(result.png);
    }
  }

  return {
    stdout: execution.logs.stdout.join("\n"),
    stderr: execution.logs.stderr.join("\n"),
    charts,
    error: execution.error
      ? `${execution.error.name}: ${execution.error.value}\n${execution.error.traceback}`
      : undefined,
  };
}
