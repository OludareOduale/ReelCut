"use client";

import { useEffect } from "react";
import { useEditor, type Toast } from "@/store/editor";

export function Toasts() {
  const toasts = useEditor((s) => s.toasts);
  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-96 flex-col gap-2" role="status" aria-live="polite">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </div>
  );
}

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useEditor((s) => s.dismissToast);
  useEffect(() => {
    const timer = setTimeout(() => dismiss(toast.id), toast.kind === "error" ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [toast.id, toast.kind, dismiss]);
  return (
    <div
      className={`flex items-start gap-3 rounded-md border px-3 py-2 text-sm shadow-lg ${
        toast.kind === "error" ? "border-red-500/50 bg-red-950/90" : "border-border bg-panel"
      }`}
    >
      <span className="flex-1 break-words">{toast.message}</span>
      <button type="button" className="text-muted hover:text-fg" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
