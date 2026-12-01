import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { fontLoader, formatBytes, weightLabel } from "../lib/fontLoader";
import type {
  FontCollection,
  FontRef,
  GoogleFontFamily,
  GoogleVariantRequest,
  LayoutMode,
  PlaygroundFontChoice,
  PreviewSettings,
} from "../types/font";
import { FontActionsMenu } from "./FontActionsMenu";

interface GoogleFontsViewProps {
  families: GoogleFontFamily[];
  layoutMode: LayoutMode;
  loading: boolean;
  cacheSizeBytes: number;
  pendingIds: Set<string>;
  searchQuery: string;
  preview: PreviewSettings;
  favorites: FontRef[];
  collections: FontCollection[];
  isFavorite: (source: "google", key: string) => boolean;
  onRefreshCatalog: () => void;
  onClearCache: () => void;
  onToggleVariants: (
    family: GoogleFontFamily,
    variants: GoogleVariantRequest[],
    active: boolean
  ) => void;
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

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "sans-serif", label: "Sans" },
  { id: "serif", label: "Serif" },
  { id: "display", label: "Display" },
  { id: "handwriting", label: "Handwriting" },
  { id: "monospace", label: "Mono" },
];

const PAGE_SIZE = 42;

export function GoogleFontsView({
  families,
  layoutMode,
  loading,
  cacheSizeBytes,
  pendingIds,
  searchQuery,
  preview,
  collections,
  isFavorite,
  onRefreshCatalog,
  onClearCache,
  onToggleVariants,
  onToggleFavorite,
  onUpdateCollectionItem,
  onCreateCollection,
  onOpenInPlayground,
}: GoogleFontsViewProps) {
  const [category, setCategory] = useState("all");
  const [variableOnly, setVariableOnly] = useState(false);
  const [activeOnly, setActiveOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return families.filter((f) => {
      if (category !== "all" && f.category !== category) return false;
      if (variableOnly && !f.variable) return false;
      if (activeOnly && f.activeVariants.length === 0) return false;
      if (q) {
        const hay = `${f.family} ${f.category} ${f.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [families, category, variableOnly, activeOnly, searchQuery]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [category, variableOnly, activeOnly, searchQuery]);

  const visible = filtered.slice(0, visibleCount);
  const remaining = filtered.length - visible.length;

  return (
    <div>
      {/* Compact desktop subheader strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-surface)] px-6 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center rounded-[7px] bg-[var(--bg-control)] p-0.5">
            {CATEGORIES.map((cat) => {
              const selected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`btn-desktop rounded-[5px] px-2.5 py-1 text-[12px] ${
                    selected
                      ? "bg-[var(--bg-app)] font-semibold text-[var(--text-primary)]"
                      : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setVariableOnly((v) => !v)}
            className={`btn-desktop h-7 rounded-[7px] border px-2.5 text-[12px] ${
              variableOnly
                ? "border-[var(--accent-focus)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                : "border-[var(--border)] bg-[var(--bg-app)] font-normal text-[var(--text-secondary)]"
            }`}
          >
            Variable
          </button>

          <button
            type="button"
            onClick={() => setActiveOnly((v) => !v)}
            className={`btn-desktop h-7 rounded-[7px] border px-2.5 text-[12px] ${
              activeOnly
                ? "border-[var(--accent-focus)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                : "border-[var(--border)] bg-[var(--bg-app)] font-normal text-[var(--text-secondary)]"
            }`}
          >
            Active Only
          </button>
        </div>

        <div className="flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
          <span className="tabular-nums">
            {filtered.length} families · Cache {formatBytes(cacheSizeBytes)}
          </span>

          <button
            type="button"
            onClick={onRefreshCatalog}
            disabled={loading}
            className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1.5 px-2.5 text-[12px] font-normal disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Sync
          </button>

          {cacheSizeBytes > 0 && (
            <button
              type="button"
              onClick={onClearCache}
              title="Delete inactive cached Google Fonts from disk"
              className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1 px-2.5 text-[12px] font-normal"
            >
              <Trash2 className="h-3 w-3" />
              Clear Cache
            </button>
          )}
        </div>
      </div>

      {loading && families.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-[13px] text-[var(--text-muted)]">
          Loading Google Fonts catalog...
        </div>
      ) : visible.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-[13px] text-[var(--text-muted)]">
          No Google Fonts match the current filters.
        </div>
      ) : (
        <div>
          <div
            className={
              layoutMode === "grid"
                ? "grid grid-cols-1 gap-3 p-5 md:grid-cols-2 xl:grid-cols-3"
                : ""
            }
          >
            {visible.map((family) => (
              <GoogleFamilyCard
                key={family.id}
                family={family}
                layoutMode={layoutMode}
                preview={preview}
                pending={pendingIds.has(family.id)}
                isFavorite={isFavorite("google", family.id)}
                collections={collections}
                onToggleVariants={onToggleVariants}
                onToggleFavorite={onToggleFavorite}
                onUpdateCollectionItem={onUpdateCollectionItem}
                onCreateCollection={onCreateCollection}
                onOpenInPlayground={onOpenInPlayground}
              />
            ))}
          </div>

          {remaining > 0 && (
            <div className="flex justify-center py-6">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="btn-desktop btn-secondary px-4 py-1.5 text-[12px] font-normal"
              >
                Load {Math.min(PAGE_SIZE, remaining)} more Google Fonts (
                {remaining} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface GoogleFamilyCardProps {
  family: GoogleFontFamily;
  layoutMode: LayoutMode;
  preview: PreviewSettings;
  pending: boolean;
  isFavorite: boolean;
  collections: FontCollection[];
  onToggleVariants: (
    family: GoogleFontFamily,
    variants: GoogleVariantRequest[],
    active: boolean
  ) => void;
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

function GoogleFamilyCard({
  family,
  layoutMode,
  preview,
  pending,
  isFavorite,
  collections,
  onToggleVariants,
  onToggleFavorite,
  onUpdateCollectionItem,
  onCreateCollection,
  onOpenInPlayground,
}: GoogleFamilyCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [loadedAlias, setLoadedAlias] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    let cancelled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          fontLoader
            .loadGooglePreview(family)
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
  }, [family]);

  const allVariantReqs: GoogleVariantRequest[] = useMemo(() => {
    const list: GoogleVariantRequest[] = [];
    for (const weight of family.weights) {
      for (const style of family.styles) {
        list.push({ weight, style });
      }
    }
    return list;
  }, [family.weights, family.styles]);

  const activeSet = new Set(family.activeVariants);
  const cachedSet = new Set(family.cachedVariants);
  const allActive =
    allVariantReqs.length > 0 &&
    allVariantReqs.every((v) => activeSet.has(`${v.weight}:${v.style}`));
  const someActive = family.activeVariants.length > 0 && !allActive;

  const specimen = preview.sampleText.trim() || family.family;
  const fontRef: FontRef = {
    source: "google",
    key: family.id,
    family: family.family,
    providerMeta: `${family.category}|${family.defSubset || "latin"}`,
  };

  const playgroundChoice: PlaygroundFontChoice = {
    source: "google",
    family: family.family,
    cssFamily: loadedAlias
      ? `"${loadedAlias}", sans-serif`
      : `"${family.family}", sans-serif`,
    googleId: family.id,
    googleSubset: family.defSubset || "latin",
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
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                onToggleVariants(family, allVariantReqs, !allActive)
              }
              title={
                allActive
                  ? `Deactivate ${family.family}`
                  : `Download & activate ${family.family} in Windows`
              }
              className={`btn-desktop flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                pending
                  ? "animate-spin border-[var(--accent-link)] border-t-transparent"
                  : allActive
                  ? "border-[var(--accent)] bg-[var(--accent)]"
                  : someActive
                  ? "border-[var(--accent-link)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-strong)] hover:border-[var(--accent-link)]"
              }`}
            >
              {!pending && someActive && (
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-link)]" />
              )}
            </button>
            <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
              {family.family}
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
              Offline preview unavailable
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
            {allVariantReqs.length}{" "}
            {allVariantReqs.length === 1 ? "style" : "styles"} ·{" "}
            {family.category}
            {family.variable ? " · VAR" : ""}
          </span>
          {family.cachedVariants.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[var(--accent-link)]">
              <Download className="h-3 w-3" />
              Cached
            </span>
          )}
        </div>
      </article>
    );
  }

  return (
    <article
      ref={cardRef}
      className="group border-b border-[var(--border-soft)] transition hover:bg-[var(--bg-hover)]"
    >
      <div className="px-6 pt-3.5 pb-4">
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                onToggleVariants(family, allVariantReqs, !allActive)
              }
              title={
                allActive
                  ? `Deactivate ${family.family} in Windows`
                  : `Download & activate all ${allVariantReqs.length} styles in Windows`
              }
              className={`btn-desktop flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                pending
                  ? "animate-spin border-[var(--accent-link)] border-t-transparent"
                  : allActive
                  ? "border-[var(--accent)] bg-[var(--accent)]"
                  : someActive
                  ? "border-[var(--accent-link)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-strong)] hover:border-[var(--accent-link)]"
              }`}
            >
              {!pending && someActive && (
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-link)]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="flex min-w-0 items-baseline gap-2 text-left"
            >
              <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {family.family}
              </h3>
              <span className="truncate text-[11px] font-normal text-[var(--text-muted)]">
                {allVariantReqs.length}{" "}
                {allVariantReqs.length === 1 ? "style" : "styles"} ·{" "}
                {family.category}
                {family.variable ? " · Variable" : ""}
                {family.cachedVariants.length > 0 ? " · Cached" : ""}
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
              onClick={() => setExpanded((v) => !v)}
              className="btn-desktop btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[12px] font-normal"
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Weights
            </button>
          </div>
        </div>

        <div
          onClick={() => setExpanded((v) => !v)}
          className="cursor-pointer pl-6"
        >
          {loadFailed ? (
            <div className="text-[12px] text-[var(--text-muted)]">
              Preview unavailable offline for {family.family}. Click the circle
              to download & activate TTFs when online.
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

      {expanded && (
        <div className="border-t border-[var(--border-soft)] bg-[var(--bg-surface)]">
          {allVariantReqs.map((req) => {
            const key = `${req.weight}:${req.style}`;
            const isAct = activeSet.has(key);
            const isCached = cachedSet.has(key);
            return (
              <div
                key={key}
                className="flex items-center justify-between border-b border-[var(--border-soft)] px-6 py-2.5 last:border-b-0 hover:bg-[var(--bg-hover)]"
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onToggleVariants(family, [req], !isAct)}
                    className={`btn-desktop h-3.5 w-3.5 rounded-full border ${
                      isAct
                        ? "border-[var(--accent)] bg-[var(--accent)]"
                        : "border-[var(--border-strong)] hover:border-[var(--accent-link)]"
                    } ${pending ? "animate-pulse opacity-50" : ""}`}
                  />
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    {req.weight} {weightLabel(req.weight)}{" "}
                    {req.style === "italic" ? "Italic" : ""}
                  </span>
                  {isCached && (
                    <span className="text-[11px] font-normal text-[var(--text-muted)]">
                      · TTF cached
                    </span>
                  )}
                </div>

                <span className="text-[11px] font-normal text-[var(--text-muted)]">
                  {isAct ? "Active in Windows" : "Click to activate"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
