"use client";

import { useState, useEffect, useRef } from "react";

export function CodeBlock({
  code,
  defaultCollapsed = false,
}: {
  code: string;
  defaultCollapsed?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const hasAutoCollapsed = useRef(false);

  // Auto-collapse when execution completes (defaultCollapsed switches to true)
  useEffect(() => {
    if (defaultCollapsed && !hasAutoCollapsed.current) {
      hasAutoCollapsed.current = true;
      setCollapsed(true);
    }
  }, [defaultCollapsed]);

  return (
    <div className="my-3 rounded-lg overflow-hidden border border-zinc-700">
      <div
        className="flex items-center justify-between px-4 py-2 bg-zinc-800 text-zinc-400 text-xs cursor-pointer"
        onClick={() => setCollapsed(!collapsed)}
      >
        <span className="flex items-center gap-2">
          <span className="text-e2b">&#9679;</span> Python
        </span>
        <span>{collapsed ? "Show" : "Hide"}</span>
      </div>
      {!collapsed && (
        <pre className="p-4 bg-zinc-900 text-zinc-100 text-sm overflow-x-auto leading-relaxed">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
