export interface CodeBlock {
  code: string;
  iteration: number;
}

export interface CodeResult {
  stdout: string;
  stderr: string;
  charts: string[];
  error?: string;
  iteration: number;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  codeBlocks?: CodeBlock[];
  codeResults?: CodeResult[];
  searchResults?: SearchResult[];
  isStreaming?: boolean;
  status?: ChatStatus;
}

export type ChatStatus =
  | "idle"
  | "thinking"
  | "code-generated"
  | "executing"
  | "searching"
  | "analyzing"
  | "complete"
  | "error";
