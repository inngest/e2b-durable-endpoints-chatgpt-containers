export type ProgressEventType =
  | "session-created"
  | "thinking"
  | "code-generated"
  | "code-executing"
  | "code-result"
  | "searching"
  | "search-result"
  | "analysis"
  | "complete"
  | "error";

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface ProgressEvent {
  type: ProgressEventType;
  timestamp: string;
  code?: string;
  stdout?: string;
  stderr?: string;
  charts?: string[]; // base64 PNG images
  text?: string;
  error?: string;
  iteration?: number;
  query?: string;
  searchResults?: SearchResultItem[];
}

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  charts: string[]; // base64 PNG images
  error?: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}
