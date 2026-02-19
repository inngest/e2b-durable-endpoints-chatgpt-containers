"use client";

import { useState, useCallback, useRef } from "react";
import type { ChatMessage, ChatStatus, CodeBlock, CodeResult, SearchResult } from "@/types";

function generateSessionId(): string {
  return `CHAT-${crypto.randomUUID().slice(0, 8)}`;
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<ChatStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const pollingRef = useRef<boolean>(false);
  const conversationIdRef = useRef<string>(crypto.randomUUID());

  const sendMessage = useCallback(
    async (content: string) => {
      if (!content.trim() || pollingRef.current) return;

      const sessionId = generateSessionId();
      const userMessage: ChatMessage = {
        id: `msg-${Date.now()}-user`,
        role: "user",
        content: content.trim(),
      };

      // Create a placeholder assistant message
      const assistantId = `msg-${Date.now()}-assistant`;
      const assistantMessage: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        codeBlocks: [],
        codeResults: [],
        isStreaming: true,
      };

      setMessages((prev) => [...prev, userMessage, assistantMessage]);
      setStatus("thinking");
      setError(null);

      // Build messages for the API (all previous messages + new user message)
      const apiMessages = [
        ...messages
          .filter((m) => !m.isStreaming)
          .map((m) => ({ role: m.role, content: m.content })),
        { role: "user" as const, content: content.trim() },
      ];

      // Fire the durable endpoint (runs in background via GET)
      const params = new URLSearchParams({
        sessionId,
        conversationId: conversationIdRef.current,
        messages: JSON.stringify(apiMessages),
      });
      fetch(`/api/chat?${params.toString()}`).catch((err) => {
        console.error("Chat request error:", err);
      });

      // Start polling for events
      pollingRef.current = true;
      let cursor = 0;

      const pollEvents = async () => {
        if (!pollingRef.current) return;

        try {
          const res = await fetch(
            `/api/events?sessionId=${encodeURIComponent(sessionId)}&cursor=${cursor}`
          );
          const data = await res.json();

          cursor = data.cursor;

          for (const event of data.events) {
            processEvent(event, assistantId);
          }

          if (data.status === "running" || data.status === "pending") {
            setTimeout(pollEvents, 500);
          } else {
            pollingRef.current = false;
          }
        } catch (err) {
          console.error("Polling error:", err);
          if (pollingRef.current) {
            setTimeout(pollEvents, 1000);
          }
        }
      };

      pollEvents();
    },
    [messages]
  );

  // Helper to update the streaming assistant message and global status in one go
  const updateAssistant = useCallback(
    (
      assistantId: string,
      newStatus: ChatStatus,
      updater?: (m: ChatMessage) => Partial<ChatMessage>
    ) => {
      setStatus(newStatus);
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== assistantId) return m;
          return { ...m, status: newStatus, ...(updater?.(m) ?? {}) };
        })
      );
    },
    []
  );

  const processEvent = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (event: any, assistantId: string) => {
      switch (event.type) {
        case "thinking":
          updateAssistant(assistantId, "thinking");
          break;

        case "code-generated": {
          const newBlock: CodeBlock = {
            code: event.code,
            iteration: event.iteration ?? 0,
          };
          updateAssistant(assistantId, "code-generated", (m) => ({
            codeBlocks: [...(m.codeBlocks || []), newBlock],
          }));
          break;
        }

        case "code-executing":
          updateAssistant(assistantId, "executing");
          break;

        case "searching":
          updateAssistant(assistantId, "searching");
          break;

        case "search-result": {
          const searchResults: SearchResult[] = (event.searchResults || []).map(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (r: any) => ({
              title: r.title || "",
              url: r.url || "",
              snippet: r.snippet || "",
            })
          );
          updateAssistant(assistantId, "analyzing", (m) => ({
            searchResults: [...(m.searchResults || []), ...searchResults],
          }));
          break;
        }

        case "code-result": {
          const newResult: CodeResult = {
            stdout: event.stdout || "",
            stderr: event.stderr || "",
            charts: event.charts || [],
            error: event.error,
            iteration: event.iteration ?? 0,
          };
          updateAssistant(assistantId, "analyzing", (m) => ({
            codeResults: [...(m.codeResults || []), newResult],
          }));
          break;
        }

        case "analysis":
          updateAssistant(assistantId, "analyzing", () => ({
            content: event.text || "",
          }));
          break;

        case "complete":
          updateAssistant(assistantId, "complete", (m) => ({
            content: m.content || event.text || "",
            isStreaming: false,
          }));
          pollingRef.current = false;
          break;

        case "error":
          setError(event.error || "An error occurred");
          updateAssistant(assistantId, "error", () => ({
            content: `Error: ${event.error || "An error occurred"}`,
            isStreaming: false,
          }));
          pollingRef.current = false;
          break;
      }
    },
    [updateAssistant]
  );

  const isLoading = pollingRef.current;

  return {
    messages,
    status,
    error,
    isLoading,
    sendMessage,
  };
}
