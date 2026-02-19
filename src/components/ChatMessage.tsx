import type { ChatMessage as ChatMessageType, SearchResult } from "@/types";
import { CodeBlock } from "./CodeBlock";
import { ChartImage } from "./ChartImage";
import ReactMarkdown from "react-markdown";

function SearchResults({ results }: { results: SearchResult[] }) {
  if (results.length === 0) return null;

  return (
    <div className="my-2 space-y-2">
      <div className="text-xs text-zinc-500 font-medium">
        Search Results
      </div>
      {results.map((result, i) => (
        <div
          key={`search-${i}`}
          className="p-3 rounded-lg bg-zinc-800/50 border border-zinc-700/50"
        >
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              {result.url ? (
                <a
                  href={result.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-e2b hover:underline"
                >
                  {result.title || result.url}
                </a>
              ) : (
                <div className="text-sm font-medium text-zinc-200">
                  {result.title}
                </div>
              )}
              {result.snippet && (
                <p className="mt-1 text-xs text-zinc-400 line-clamp-2">
                  {result.snippet}
                </p>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function StreamingStatus({ status }: { status?: string }) {
  let label = "";
  let detail = "";

  switch (status) {
    case "thinking":
      label = "Thinking";
      detail = "Analyzing your question and planning the approach...";
      break;
    case "code-generated":
      label = "Code ready";
      detail = "Preparing to execute in sandbox...";
      break;
    case "executing":
      label = "Running code";
      detail = "Executing Python in a secure E2B sandbox...";
      break;
    case "searching":
      label = "Searching";
      detail = "Searching the web with Exa...";
      break;
    case "analyzing":
      label = "Analyzing";
      detail = "Reviewing the results...";
      break;
    default:
      return null;
  }

  return (
    <div className="flex items-start gap-3 py-2">
      <div className="relative flex-shrink-0 mt-0.5">
        <span className="flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-e2b opacity-75" />
          <span className="relative inline-flex rounded-full h-3 w-3 bg-e2b" />
        </span>
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium text-zinc-200">{label}</div>
        <div className="text-xs text-zinc-500">{detail}</div>
      </div>
    </div>
  );
}

function ExecutionIndicator() {
  return (
    <div className="my-2 flex items-center gap-3 px-4 py-3 rounded-lg bg-zinc-800/50 border border-zinc-700/50">
      <div className="relative flex-shrink-0">
        <span className="flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-e2b opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-e2b" />
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm text-zinc-300">Executing in E2B sandbox...</div>
        <div className="mt-1.5 h-1 w-full rounded-full bg-zinc-700 overflow-hidden">
          <div className="h-full w-1/3 rounded-full bg-e2b/60 animate-[shimmer_1.5s_ease-in-out_infinite]" />
        </div>
      </div>
    </div>
  );
}

export function ChatMessage({ message }: { message: ChatMessageType }) {
  const isUser = message.role === "user";
  const isStreaming = message.isStreaming;
  const messageStatus = message.status;

  // Determine if we should show the streaming status (no content and no completed code results yet)
  const hasCompletedResults = (message.codeResults?.length ?? 0) > 0;
  const hasCodeBlocks = (message.codeBlocks?.length ?? 0) > 0;
  const hasSearchResults = (message.searchResults?.length ?? 0) > 0;
  const showThinkingStatus =
    isStreaming &&
    !message.content &&
    !hasCodeBlocks &&
    !hasSearchResults &&
    (messageStatus === "thinking" || !messageStatus);
  const showSearchingStatus =
    isStreaming &&
    !message.content &&
    !hasCodeBlocks &&
    messageStatus === "searching";

  // Show execution indicator after the last code block if it has no result yet
  const lastCodeBlockIdx = (message.codeBlocks?.length ?? 0) - 1;
  const lastCodeBlockHasResult =
    lastCodeBlockIdx >= 0 && (message.codeResults?.length ?? 0) > lastCodeBlockIdx;
  const showExecutionIndicator =
    isStreaming &&
    hasCodeBlocks &&
    !lastCodeBlockHasResult &&
    (messageStatus === "executing" || messageStatus === "code-generated");

  return (
    <div className={`py-6 ${isUser ? "" : "bg-zinc-900/50"}`}>
      <div className="max-w-3xl mx-auto px-4">
        <div className="flex gap-4">
          <div
            className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
              isUser
                ? "bg-zinc-700 text-zinc-200"
                : "bg-e2b text-zinc-950"
            }`}
          >
            {isUser ? "U" : "AI"}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs text-zinc-500 mb-1">
              {isUser ? "You" : "Data Analyst"}
            </div>

            {/* User message: just text */}
            {isUser && (
              <p className="text-zinc-100 whitespace-pre-wrap">
                {message.content}
              </p>
            )}

            {/* Assistant message */}
            {!isUser && (
              <div>
                {/* Prominent thinking/status indicator (before any code blocks) */}
                {showThinkingStatus && (
                  <StreamingStatus status={messageStatus} />
                )}

                {/* Searching status */}
                {showSearchingStatus && (
                  <StreamingStatus status="searching" />
                )}

                {/* Search results */}
                {hasSearchResults && (
                  <SearchResults results={message.searchResults!} />
                )}

                {/* Code blocks with results */}
                {message.codeBlocks?.map((block, i) => {
                  const result = message.codeResults?.[i];
                  const hasOutput =
                    result &&
                    (result.charts?.length > 0 || result.stdout || result.error);

                  return (
                    <div key={`code-${i}`}>
                      <CodeBlock
                        code={block.code}
                        defaultCollapsed={!!hasOutput}
                      />

                      {/* Show corresponding result if available */}
                      {result && (
                        <div>
                          {result.error && (
                            <div className="my-2 p-3 rounded-lg bg-red-950/50 border border-red-800 text-red-300 text-sm font-mono whitespace-pre-wrap">
                              {result.error}
                            </div>
                          )}
                          {result.stdout && (
                            <div className="my-2 p-3 rounded-lg bg-zinc-800 text-zinc-300 text-sm font-mono whitespace-pre-wrap max-h-60 overflow-y-auto">
                              <div className="text-xs text-zinc-500 mb-1">
                                Output
                              </div>
                              {result.stdout}
                            </div>
                          )}
                          {result.charts?.map((chart, j) => (
                            <ChartImage
                              key={`chart-${i}-${j}`}
                              base64={chart}
                            />
                          ))}
                        </div>
                      )}

                      {/* Execution indicator after the last code block with no result */}
                      {i === lastCodeBlockIdx && showExecutionIndicator && (
                        <ExecutionIndicator />
                      )}
                    </div>
                  );
                })}

                {/* Status indicator between code result and final analysis */}
                {isStreaming &&
                  hasCompletedResults &&
                  !message.content &&
                  messageStatus === "analyzing" && (
                    <StreamingStatus status="analyzing" />
                  )}

                {/* Analysis text (rendered as markdown) */}
                {message.content && (
                  <div className="text-zinc-100 leading-relaxed prose prose-invert prose-sm max-w-none prose-headings:text-zinc-100 prose-p:text-zinc-200 prose-strong:text-white prose-li:text-zinc-200 prose-code:text-e2b prose-code:bg-zinc-800 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-pre:bg-zinc-800">
                    <ReactMarkdown>{message.content}</ReactMarkdown>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
