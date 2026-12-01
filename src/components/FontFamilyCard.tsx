import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, FolderSearch } from "lucide-react";
import { fontLoader } from "../lib/fontLoader";
import type {
  FontCollection,
  FontFamilyGroup,
  FontRef,
  LayoutMode,
  PlaygroundFontChoice,
  PreviewSettings,
} from "../types/font";
import { FontActionsMenu } from "./FontActionsMenu";
import { FontVariantRow } from "./FontVariantRow";

interface FontFamilyCardProps {
  group: FontFamilyGroup;
  layoutMode: LayoutMode;
  preview: PreviewSettings;
  pendingFontIds: Set<string>;
  isFavorite: boolean;
  collections: FontCollection[];
  onToggleFontsActive: (fontIds: string[], active: boolean) => void;
  onRevealInExplorer: (filePath: string) => void;
  onToggleFavorite: (item: FontRef) => void;
  onUpdateCollectionItem: (
    collectionId: string,
    item: FontRef,
    add: boolean
  ) => void;
  onCreateCollection: (
    name: string,
    color: string
  ) => Promise<FontCollection[] | null>;
  onOpenInPlayground: (choice: PlaygroundFontChoice) => void;
}

const WATERFALL_SIZES = [12, 16, 20, 28, 36, 48, 64];

export function FontFamilyCard({
  group,
  layoutMode,
  preview,
  pendingFontIds,
  isFavorite,
  collections,
  onToggleFontsActive,
  onRevealInExplorer,
  onToggleFavorite,
  onUpdateCollectionItem,
  onCreateCollection,
  onOpenInPlayground,
}: FontFamilyCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [detailTab, setDetailTab] = useState<"styles" | "waterfall">("styles");
  const [loadedAlias, setLoadedAlias] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const previewFace = group.previewFace;

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    let cancelled = false;
    setLoadFailed(false);

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          fontLoader
            .loadFont(previewFace)
            .then((alias) => {
              if (!cancelled) setLoadedAlias(alias);
            })
            .catch(() => {
              if (!cancelled) setLoadFailed(true);
            });
        }
      },
      { rootMargin: "350px" }
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [previewFace]);

  const activatableIds = group.variants
    .filter((v) => v.activatable)
    .map((v) => v.id);
  const isFamilyPending = group.variants.some((v) => pendingFontIds.has(v.id));
  const allActive =
    group.activatableCount > 0 && group.activeCount === group.activatableCount;
  const someActive =
    group.activeCount > 0 && group.activeCount < group.activatableCount;

  const specimen = preview.sampleText.trim() || group.family;
  const fontRef: FontRef = {
    source: "local",
    key: group.key,
    family: group.family,
    providerMeta: group.formats.join(", "),
  };

  const playgroundChoice: PlaygroundFontChoice = {
    source: "local",
    family: group.family,
    cssFamily: loadedAlias
      ? `"${loadedAlias}", sans-serif`
      : `"${group.family}", sans-serif`,
  };

  if (layoutMode === "grid") {
    return (
      <article
        ref={cardRef}
        className={`flex flex-col justify-between rounded-[12px] border p-4 transition ${
          allActive || someActive
            ? "border-[var(--accent)]/60 bg-[var(--bg-surface)]"
            : "border-[var(--border)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {group.activatableCount > 0 && (
              <button
                type="button"
                disabled={isFamilyPending}
                onClick={() => onToggleFontsActive(activatableIds, !allActive)}
                title={allActive ? "Deactivate family" : "Activate family"}
                className={`btn-desktop flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                  allActive
                    ? "border-[var(--accent)] bg-[var(--accent)]"
                    : someActive
                    ? "border-[var(--accent-link)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-strong)] hover:border-[var(--accent-link)]"
                }`}
              >
                {someActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-link)]" />
                )}
              </button>
            )}
            <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
              {group.family}
            </h3>
          </div>

          <FontActionsMenu
            fontRef={fontRef}
            isFavorite={isFavorite}
            collections={collections}
            playgroundChoice={playgroundChoice}
            onToggleFavorite={onToggleFavorite}
            onUpdateCollectionItem={onUpdateCollectionItem}
            onCreateCollection={onCreateCollection}
            onOpenInPlayground={onOpenInPlayground}
          />
        </div>

        <div className="my-4 min-h-[56px] overflow-hidden">
          {loadFailed ? (
            <span className="text-[12px] text-[var(--text-muted)]">
              {previewFace.format.toUpperCase()} preview unavailable
            </span>
          ) : (
            <div
              className="line-clamp-2 break-words text-[var(--text-primary)]"
              style={{
                fontFamily: loadedAlias
                  ? `"${loadedAlias}", sans-serif`
                  : "inherit",
                fontSize: `${Math.min(preview.fontSize, 34)}px`,
                lineHeight: 1.22,
                letterSpacing: `${preview.letterSpacing}em`,
                opacity: loadedAlias ? 1 : 0.25,
              }}
            >
              {specimen}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>
            {group.totalCount} {group.totalCount === 1 ? "style" : "styles"} ·{" "}
            {group.formats.map((f) => f.toUpperCase()).join(", ")}
            {group.isVariable ? " · VAR" : ""}
          </span>
          <button
            type="button"
            onClick={() => onRevealInExplorer(previewFace.filePath)}
            title="Reveal in Explorer"
            className="btn-desktop btn-ghost p-1 text-[var(--text-muted)]"
          >
            <FolderSearch className="h-3.5 w-3.5" />
          </button>
        </div>
      </article>
    );
  }

  return (
    <article
      ref={cardRef}
      className="group border-b border-[var(--border-soft)] transition hover:bg-[var(--bg-hover)]"
    >
      {/* Flat FontBase specimen row */}
      <div className="px-6 pt-3.5 pb-4">
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {group.activatableCount > 0 ? (
              <button
                type="button"
                disabled={isFamilyPending}
                onClick={() => onToggleFontsActive(activatableIds, !allActive)}
                title={
                  allActive
                    ? `Deactivate all ${group.activatableCount} styles of ${group.family}`
                    : `Activate ${group.family} temporarily in Windows`
                }
                className={`btn-desktop flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                  allActive
                    ? "border-[var(--accent)] bg-[var(--accent)]"
                    : someActive
                    ? "border-[var(--accent-link)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-strong)] hover:border-[var(--accent-link)]"
                } ${isFamilyPending ? "animate-pulse opacity-60" : ""}`}
              >
                {someActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-link)]" />
                )}
              </button>
            ) : (
              <span
                title="Web font family (preview only)"
                className="h-3.5 w-3.5 shrink-0 rounded-full border border-dashed border-[var(--border)] opacity-50"
              />
            )}

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="flex min-w-0 items-baseline gap-2 text-left"
            >
              <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {group.family}
              </h3>
              <span className="truncate text-[11px] font-normal text-[var(--text-muted)]">
                {group.totalCount}{" "}
                {group.totalCount === 1 ? "style" : "styles"} ·{" "}
                {group.formats.map((f) => f.toUpperCase()).join(", ")}
                {group.isVariable ? " · Variable" : ""}
                {group.folderNames.length > 0
                  ? ` · ${group.folderNames.join(", ")}`
                  : ""}
              </span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1 opacity-70 transition group-hover:opacity-100">
            <FontActionsMenu
              fontRef={fontRef}
              isFavorite={isFavorite}
              collections={collections}
              playgroundChoice={playgroundChoice}
              onToggleFavorite={onToggleFavorite}
              onUpdateCollectionItem={onUpdateCollectionItem}
              onCreateCollection={onCreateCollection}
              onOpenInPlayground={onOpenInPlayground}
            />

            <button
              type="button"
              onClick={() => onRevealInExplorer(previewFace.filePath)}
              title="Reveal font file in Explorer"
              className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
            >
              <FolderSearch className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="btn-desktop btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[12px] font-normal"
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Inspect
            </button>
          </div>
        </div>

        {/* Live specimen */}
        <div
          onClick={() => setExpanded((v) => !v)}
          className="cursor-pointer pl-6"
        >
          {loadFailed ? (
            <div className="text-[12px] text-[var(--text-muted)]">
              {previewFace.format === "ttc"
                ? `${group.family} (.ttc collection) — toggle the circle to activate temporarily in Windows apps.`
                : `Unable to render preview for ${previewFace.fileName}.`}
            </div>
          ) : (
            <div
              className="break-words text-[var(--text-primary)] transition-opacity duration-150"
              style={{
                fontFamily: loadedAlias
                  ? `"${loadedAlias}", sans-serif`
                  : "inherit",
                fontSize: `${preview.fontSize}px`,
                lineHeight: preview.lineHeight,
                letterSpacing: `${preview.letterSpacing}em`,
                textAlign: preview.align,
                opacity: loadedAlias ? 1 : 0.25,
              }}
            >
              {specimen}
            </div>
          )}
        </div>
      </div>

      {/* Expandable Family Inspector (Styles & Waterfall) */}
      {expanded && (
        <div className="border-t border-[var(--border-soft)] bg-[var(--bg-surface)]">
          <div className="flex items-center gap-1 px-6 py-2">
            <button
              type="button"
              onClick={() => setDetailTab("styles")}
              className={`btn-desktop rounded-[6px] px-2.5 py-1 text-[11px] ${
                detailTab === "styles"
                  ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                  : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Styles ({group.variants.length})
            </button>
            <button
              type="button"
              onClick={() => setDetailTab("waterfall")}
              className={`btn-desktop rounded-[6px] px-2.5 py-1 text-[11px] ${
                detailTab === "waterfall"
                  ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                  : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Waterfall
            </button>
          </div>

          {detailTab === "styles" ? (
            <div>
              {group.variants.map((variant) => (
                <FontVariantRow
                  key={variant.id}
                  font={variant}
                  preview={preview}
                  pending={pendingFontIds.has(variant.id)}
                  onToggleActive={(id, active) =>
                    onToggleFontsActive([id], active)
                  }
                  onRevealInExplorer={onRevealInExplorer}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-3 border-t border-[var(--border-soft)] px-6 py-4">
              {WATERFALL_SIZES.map((sz) => (
                <div key={sz} className="flex items-baseline gap-4">
                  <span className="w-10 shrink-0 text-right text-[11px] text-[var(--text-muted)] tabular-nums">
                    {sz}px
                  </span>
                  <div
                    className="min-w-0 flex-1 truncate text-[var(--text-primary)]"
                    style={{
                      fontFamily: loadedAlias
                        ? `"${loadedAlias}", sans-serif`
                        : "inherit",
                      fontSize: `${sz}px`,
                      lineHeight: 1.2,
                    }}
                  >
                    {specimen}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
