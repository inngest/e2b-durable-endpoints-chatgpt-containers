/**
 * In-memory event store for polling-based progress updates.
 *
 * IMPORTANT: emitProgress is called outside step.run() in Inngest durable endpoints,
 * meaning it re-executes on every replay. All operations must be idempotent.
 * We use MD5-based dedup keys to prevent duplicate events.
 */

import { createHash } from "crypto";
import type { ProgressEvent, ProgressEventType } from "./types";

interface StoredEvent {
  seq: number;
  data: ProgressEvent;
  eventKey: string;
}

interface Session {
  status: "running" | "complete" | "error";
  events: StoredEvent[];
  eventKeys: Set<string>;
}

// Module-level store — persists across requests in `next dev`
const sessions = new Map<string, Session>();

// Sandbox tracking per conversation — maps conversationId → sandboxId
const conversationSandboxes = new Map<string, string>();

/**
 * Get the sandbox ID associated with a conversation, if any.
 */
export function getSandboxId(conversationId: string): string | null {
  return conversationSandboxes.get(conversationId) ?? null;
}

/**
 * Store the sandbox ID for a conversation.
 */
export function storeSandboxId(conversationId: string, sandboxId: string): void {
  conversationSandboxes.set(conversationId, sandboxId);
}

/**
 * Generate a deterministic key for an event to deduplicate across Inngest replays.
 */
function makeEventKey(
  sessionId: string,
  event: Omit<ProgressEvent, "timestamp">
): string {
  const keyParts = [
    sessionId,
    event.type,
    event.code ?? "",
    event.text ?? "",
    event.iteration?.toString() ?? "",
    event.stdout?.substring(0, 100) ?? "",
    event.query ?? "",
  ].join("|");
  return createHash("md5").update(keyParts).digest("hex").substring(0, 16);
}

/**
 * Create a session (idempotent — no-op if already exists)
 */
export function createSession(sessionId: string): void {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, {
      status: "running",
      events: [],
      eventKeys: new Set(),
    });
  }
}

/**
 * Emit a progress event for a session.
 * Idempotent via event key deduplication. Never throws.
 */
export function emitProgress(
  sessionId: string,
  event: Omit<ProgressEvent, "timestamp">
): void {
  try {
    const session = sessions.get(sessionId);
    if (!session) return;

    const eventKey = makeEventKey(sessionId, event);

    // Dedup: skip if we already have this event
    if (session.eventKeys.has(eventKey)) return;

    const fullEvent: ProgressEvent = {
      ...event,
      timestamp: new Date().toISOString(),
    };

    const seq = session.events.length;
    session.events.push({ seq, data: fullEvent, eventKey });
    session.eventKeys.add(eventKey);

    // Update session status on terminal events
    if (event.type === "complete") {
      session.status = "complete";
    } else if (event.type === "error") {
      session.status = "error";
    }
  } catch (err) {
    // Never throw from emitProgress — it runs outside step.run()
    console.error(
      `[emitProgress] Failed to emit ${event.type} for ${sessionId}:`,
      err
    );
  }
}

/**
 * Get events since a cursor for a session.
 * Returns null if session doesn't exist.
 */
export function getEventsSinceCursor(sessionId: string, cursor: number) {
  const session = sessions.get(sessionId);

  if (!session) return null;

  const events = session.events
    .filter((e) => e.seq >= cursor)
    .map((e) => ({ ...e.data, seq: e.seq }));

  return {
    events,
    cursor: session.events.length,
    status: session.status,
  };
}
