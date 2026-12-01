import { useEffect, useRef, useState } from "react";
import { FolderSearch } from "lucide-react";
import { fontLoader, formatBytes, weightLabel } from "../lib/fontLoader";
import type { FontFaceRecord, PreviewSettings } from "../types/font";

interface FontVariantRowProps {
  font: FontFaceRecord;
  preview: PreviewSettings;
  pending: boolean;
  onToggleActive: (fontId: string, active: boolean) => void;
  onRevealInExplorer: (filePath: string) => void;
}

export function FontVariantRow({
  font,
  preview,
  pending,
  onToggleActive,
  onRevealInExplorer,
}: FontVariantRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [loadedAlias, setLoadedAlias] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    let cancelled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          fontLoader
            .loadFont(font)
            .then((alias) => {
              if (!cancelled) setLoadedAlias(alias);
            })
            .catch(() => {
              if (!cancelled) setLoadFailed(true);
            });
        }
      },
      { rootMargin: "250px" }
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [font]);

  const specimen =
    preview.sampleText.trim() || `${font.family} ${font.subfamily}`;

  return (
    <div
      ref={rowRef}
      className="flex items-center justify-between gap-4 border-t border-[var(--border-soft)] px-6 py-2.5 transition hover:bg-[var(--bg-hover)]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {font.activatable ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => onToggleActive(font.id, !font.active)}
            title={
              font.active
                ? "Deactivate font in Windows"
                : "Activate font temporarily in Windows"
            }
            className={`btn-desktop h-3.5 w-3.5 shrink-0 rounded-full border ${
              font.active
                ? "border-[var(--accent)] bg-[var(--accent)]"
                : "border-[var(--border-strong)] hover:border-[var(--accent-link)]"
            } ${pending ? "animate-pulse opacity-50" : ""}`}
          />
        ) : (
          <span
            title="Web fonts (WOFF/WOFF2) can be previewed here, not activated in Windows GDI"
            className="h-3.5 w-3.5 shrink-0 rounded-full border border-dashed border-[var(--border)] opacity-45"
          />
        )}

        <div className="w-44 shrink-0">
          <div className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
            {font.subfamily}
          </div>
          <div className="text-[11px] font-normal text-[var(--text-muted)]">
            {font.weight} {weightLabel(font.weight)} ·{" "}
            <span className="uppercase">{font.format}</span> ·{" "}
            {formatBytes(font.fileSize)}
          </div>
        </div>

        <div className="min-w-0 flex-1 overflow-hidden">
          {loadFailed ? (
            <span className="text-[12px] text-[var(--text-muted)] italic">
              {font.format === "ttc"
                ? "TTC collection face (activatable in Windows apps)"
                : "Preview unavailable for this font"}
            </span>
          ) : (
            <div
              className="truncate text-[var(--text-primary)]"
              style={{
                fontFamily: loadedAlias
                  ? `"${loadedAlias}", sans-serif`
                  : "inherit",
                fontSize: `${Math.min(preview.fontSize, 28)}px`,
                lineHeight: preview.lineHeight,
                letterSpacing: `${preview.letterSpacing}em`,
                opacity: loadedAlias ? 1 : 0.35,
              }}
            >
              {specimen}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden text-[11px] font-normal text-[var(--text-muted)] tabular-nums sm:inline">
          {font.glyphCount} glyphs
        </span>
        <button
          type="button"
          onClick={() => onRevealInExplorer(font.filePath)}
          title={`Reveal ${font.fileName} in Explorer`}
          className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
        >
          <FolderSearch className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
