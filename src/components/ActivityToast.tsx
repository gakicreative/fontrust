import { AlertCircle, CheckCircle2, Radio, X } from "lucide-react";
import type { ActivityNotice } from "../types/font";

interface ActivityToastProps {
  notices: ActivityNotice[];
  onDismiss: (id: string) => void;
}

export function ActivityToast({ notices, onDismiss }: ActivityToastProps) {
  if (notices.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-40 flex w-76 flex-col gap-2">
      {notices.map((notice) => (
        <div
          key={notice.id}
          className="app-frosted pointer-events-auto flex items-start gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2.5"
        >
          {notice.kind === "delta" ? (
            <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-link)]" />
          ) : notice.kind === "error" ? (
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-primary)]" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-link)]" />
          )}

          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-[var(--text-primary)]">
              {notice.title}
            </div>
            {notice.detail && (
              <div className="mt-0.5 truncate text-[11px] font-normal text-[var(--text-muted)]">
                {notice.detail}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onDismiss(notice.id)}
            className="btn-desktop rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
