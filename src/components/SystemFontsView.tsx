import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Info,
  RefreshCw,
} from "lucide-react";
import { openExternalUrl } from "../lib/tauri";
import type {
  FontCollection,
  FontRef,
  PlaygroundFontChoice,
  PreviewSettings,
  SystemFontFamily,
  SystemFontOrigin,
} from "../types/font";
import { FontActionsMenu } from "./FontActionsMenu";

interface SystemFontsViewProps {
  families: SystemFontFamily[];
  totalFaces: number;
  creativeCloudCount: number;
  loading: boolean;
  searchQuery: string;
  preview: PreviewSettings;
  collections: FontCollection[];
  isFavorite: (source: "system", key: string) => boolean;
  onRefresh: () => void;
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

const ORIGIN_TABS: { id: "all" | SystemFontOrigin; label: string }[] = [
  { id: "all", label: "All System" },
  { id: "creative_cloud", label: "Creative Cloud / Session" },
  { id: "user", label: "User Installed" },
  { id: "windows", label: "Windows Core" },
];

export function SystemFontsView({
  families,
  totalFaces,
  creativeCloudCount,
  loading,
  searchQuery,
  preview,
  collections,
  isFavorite,
  onRefresh,
  onToggleFavorite,
  onUpdateCollectionItem,
  onCreateCollection,
  onOpenInPlayground,
}: SystemFontsViewProps) {
  const [originFilter, setOriginFilter] = useState<"all" | SystemFontOrigin>(
    "all"
  );
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return families.filter((f) => {
      if (originFilter !== "all" && f.origin !== originFilter) return false;
      if (q && !f.family.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [families, originFilter, searchQuery]);

  return (
    <div>
      {/* Compact Hybrid Info & Origin Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-surface)] px-6 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-[7px] bg-[var(--bg-control)] p-0.5">
            {ORIGIN_TABS.map((tab) => {
              const selected = originFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOriginFilter(tab.id)}
                  className={`btn-desktop rounded-[5px] px-2.5 py-1 text-[12px] ${
                    selected
                      ? "bg-[var(--bg-app)] font-semibold text-[var(--text-primary)]"
                      : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {tab.label}
                  {tab.id === "creative_cloud" && creativeCloudCount > 0 && (
                    <span className="ml-1 text-[11px] font-semibold text-[var(--accent-link)]">
                      ({creativeCloudCount})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <span
            title="Fonts synced through Adobe Creative Cloud Desktop update here automatically via WM_FONTCHANGE."
            className="hidden items-center gap-1.5 text-[11px] text-[var(--text-muted)] lg:inline-flex"
          >
            <Info className="h-3.5 w-3.5 text-[var(--accent-link)]" />
            Syncs automatically with Creative Cloud Desktop
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[12px] text-[var(--text-muted)] tabular-nums">
            {filtered.length} families · {totalFaces} styles
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1.5 px-2.5 text-[12px] font-normal disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => openExternalUrl("https://fonts.adobe.com/my_fonts")}
            className="btn-desktop btn-primary inline-flex h-7 items-center gap-1.5 px-3 text-[12px] font-semibold"
          >
            Adobe Fonts
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>

      {loading && families.length === 0 ? (
        <div className="flex h-56 items-center justify-center text-[13px] text-[var(--text-muted)]">
          Enumerating Windows & Creative Cloud fonts...
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex h-56 items-center justify-center text-[13px] text-[var(--text-muted)]">
          No system fonts match this filter.
        </div>
      ) : (
        <div>
          {filtered.slice(0, 120).map((fam) => {
            const isOpen = Boolean(expanded[fam.family]);
            const specimen = preview.sampleText.trim() || fam.family;
            const fontRef: FontRef = {
              source: "system",
              key: fam.family.toLowerCase(),
              family: fam.family,
              providerMeta: fam.origin,
            };

            return (
              <article
                key={fam.family}
                className="group border-b border-[var(--border-soft)] transition hover:bg-[var(--bg-hover)]"
              >
                <div className="px-6 pt-3.5 pb-4">
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          fam.managedByFontrust
                            ? "bg-[var(--accent)]"
                            : fam.origin === "creative_cloud"
                            ? "border-2 border-[var(--accent-link)]"
                            : "bg-[var(--border-strong)]"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [fam.family]: !prev[fam.family],
                          }))
                        }
                        className="flex min-w-0 items-baseline gap-2 text-left"
                      >
                        <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                          {fam.family}
                        </h3>
                        <span className="truncate text-[11px] font-normal text-[var(--text-muted)]">
                          {fam.styles.length}{" "}
                          {fam.styles.length === 1 ? "style" : "styles"} ·{" "}
                          {originLabel(fam.origin, fam.managedByFontrust)}
                        </span>
                      </button>
                    </div>

                    <div className="flex shrink-0 items-center gap-1 opacity-70 transition group-hover:opacity-100">
                      <FontActionsMenu
                        fontRef={fontRef}
                        isFavorite={isFavorite(
                          "system",
                          fam.family.toLowerCase()
                        )}
                        collections={collections}
                        playgroundChoice={{
                          source: "system",
                          family: fam.family,
                          cssFamily: `"${fam.family}", sans-serif`,
                        }}
                        onToggleFavorite={onToggleFavorite}
                        onUpdateCollectionItem={onUpdateCollectionItem}
                        onCreateCollection={onCreateCollection}
                        onOpenInPlayground={onOpenInPlayground}
                      />

                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [fam.family]: !prev[fam.family],
                          }))
                        }
                        className="btn-desktop btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[12px] font-normal"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        Styles
                      </button>
                    </div>
                  </div>

                  <div
                    onClick={() =>
                      setExpanded((prev) => ({
                        ...prev,
                        [fam.family]: !prev[fam.family],
                      }))
                    }
                    className="cursor-pointer pl-5"
                  >
                    <div
                      className="break-words text-[var(--text-primary)]"
                      style={{
                        fontFamily: `"${fam.family}", sans-serif`,
                        fontSize: `${preview.fontSize}px`,
                        lineHeight: preview.lineHeight,
                        letterSpacing: `${preview.letterSpacing}em`,
                        textAlign: preview.align,
                      }}
                    >
                      {specimen}
                    </div>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-[var(--border-soft)] bg-[var(--bg-surface)]">
                    {fam.styles.map((st, idx) => (
                      <div
                        key={`${st.fullName}-${idx}`}
                        className="flex items-center justify-between gap-4 border-b border-[var(--border-soft)] px-6 py-2.5 last:border-b-0"
                      >
                        <div className="w-44 shrink-0">
                          <div className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                            {st.styleName}
                          </div>
                          <div className="text-[11px] font-normal text-[var(--text-muted)]">
                            {st.weight} {st.isItalic ? "Italic" : ""}
                          </div>
                        </div>
                        <div
                          className="min-w-0 flex-1 truncate text-[var(--text-primary)]"
                          style={{
                            fontFamily: `"${fam.family}", sans-serif`,
                            fontWeight: st.weight,
                            fontStyle: st.isItalic ? "italic" : "normal",
                            fontSize: `${Math.min(preview.fontSize, 28)}px`,
                          }}
                        >
                          {specimen}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
          {filtered.length > 120 && (
            <div className="py-4 text-center text-[12px] text-[var(--text-muted)]">
              Showing first 120 of {filtered.length} matching families — refine
              with search above.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function originLabel(origin: SystemFontOrigin, managed: boolean): string {
  if (managed) return "FontRust Active";
  if (origin === "creative_cloud") return "Creative Cloud / Session";
  if (origin === "user") return "User Installed";
  return "Windows";
}
