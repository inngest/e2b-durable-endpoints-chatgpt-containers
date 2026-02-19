import type { ChatStatus } from "@/types";

const STATUS_LABELS: Record<ChatStatus, string> = {
  idle: "",
  thinking: "Thinking...",
  "code-generated": "Writing code...",
  executing: "Executing in sandbox...",
  searching: "Searching the web...",
  analyzing: "Analyzing results...",
  complete: "",
  error: "",
};

export function StatusIndicator({ status }: { status: ChatStatus }) {
  const label = STATUS_LABELS[status];
  if (!label) return null;

  return (
    <div className="flex items-center gap-2 px-4 py-2 text-sm text-zinc-400">
      <div className="relative flex h-2.5 w-2.5">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-e2b opacity-75" />
        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-e2b" />
      </div>
      {label}
    </div>
  );
}
