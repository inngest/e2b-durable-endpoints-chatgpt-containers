"use client";

import { useEffect, useRef } from "react";
import { useChat } from "@/hooks/useChat";
import { ChatMessage } from "@/components/ChatMessage";
import { ChatInput } from "@/components/ChatInput";

export default function Home() {
  const { messages, status, isLoading, sendMessage } = useChat();
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, status]);

  return (
    <div className="flex flex-col h-screen">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-zinc-950 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-e2b flex items-center justify-center text-zinc-950 text-sm font-bold">
            E2B
          </div>
          <div>
            <h1 className="text-sm font-semibold text-zinc-100">
              AI Data Analyst
            </h1>
            <p className="text-xs text-zinc-500">
              Powered by E2B sandboxes + Inngest durable endpoints
            </p>
          </div>
        </div>
      </header>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto chat-scroll">
        {messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center max-w-md px-4">
              <div className="w-16 h-16 rounded-2xl bg-e2b-muted flex items-center justify-center mx-auto mb-4">
                <span className="text-2xl">📊</span>
              </div>
              <h2 className="text-xl font-semibold text-zinc-100 mb-2">
                AI Data Analyst
              </h2>
              <p className="text-sm text-zinc-400 mb-6">
                Ask any data question. I&apos;ll write Python code, execute it
                in a persistent cloud sandbox, and create charts. Ask
                follow-ups — your data stays in memory across turns.
              </p>
              <div className="flex flex-wrap gap-2 justify-center">
                {[
                  "Fetch Bitcoin prices for the last 30 days and chart them",
                  "Now zoom in on just the last 7 days",
                  "Search the web for latest US GDP data and visualize it",
                ].map((example) => (
                  <button
                    key={example}
                    onClick={() => sendMessage(example)}
                    disabled={isLoading}
                    className="text-xs px-3 py-1.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-e2b/50 hover:text-e2b-light transition-colors disabled:opacity-50"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {messages.map((message) => (
          <ChatMessage key={message.id} message={message} />
        ))}

      </div>

      {/* Input */}
      <ChatInput onSend={sendMessage} disabled={isLoading} />
    </div>
  );
}
