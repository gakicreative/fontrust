import { useEffect, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  FolderPlus,
  LayoutGrid,
  LayoutList,
  PanelLeftOpen,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { SAMPLE_PRESETS } from "../hooks/useFontLibrary";
import type {
  FontFormat,
  LayoutMode,
  PreviewSettings,
  SortOption,
} from "../types/font";

interface TopToolbarProps {
  viewTitle: string;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  formatFilter: FontFormat | "all";
  onFormatFilterChange: (fmt: FontFormat | "all") => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  preview: PreviewSettings;
  onPreviewChange: (next: PreviewSettings) => void;
  totalFamilies: number;
  totalFaces: number;
  showFormatChips: boolean;
  showLayoutToggle: boolean;
  busyAction: boolean;
  onAddFolder: () => void;
}

export function TopToolbar({
  viewTitle,
  sidebarCollapsed,
  onExpandSidebar,
  searchQuery,
  onSearchChange,
  formatFilter,
  onFormatFilterChange,
  sortBy,
  onSortChange,
  layoutMode,
  onLayoutModeChange,
  preview,
  onPreviewChange,
  totalFamilies,
  totalFaces,
  showFormatChips,
  showLayoutToggle,
  busyAction,
  onAddFolder,
}: TopToolbarProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [showTuning, setShowTuning] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="app-frosted sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg-toolbar)]">
      {/* Row 1: Primary Desktop Toolbar */}
      <div className="flex h-12 items-center justify-between gap-3 px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={onExpandSidebar}
              title="Show sidebar"
              className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          <h1 className="truncate text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            {viewTitle}
          </h1>

          <span className="hidden text-[12px] font-normal text-[var(--text-muted)] tabular-nums sm:inline">
            {totalFamilies} {totalFamilies === 1 ? "family" : "families"} ·{" "}
            {totalFaces} {totalFaces === 1 ? "style" : "styles"}
          </span>
        </div>

        {/* Search input */}
        <div className="flex h-8 max-w-md flex-1 items-center gap-2 rounded-[8px] border border-transparent bg-[var(--bg-control)] px-3 focus-within:border-[var(--accent-focus)]">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <input
            ref={searchRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search fonts... (Ctrl+K)"
            className="w-full bg-transparent text-[13px] font-normal text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="btn-desktop text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Right controls */}
        <div className="flex shrink-0 items-center gap-2">
          {showLayoutToggle && (
            <div className="flex h-8 items-center rounded-[7px] bg-[var(--bg-control)] p-0.5">
              <button
                type="button"
                onClick={() => onLayoutModeChange("list")}
                title="List view"
                className={`btn-desktop flex h-7 w-7 items-center justify-center rounded-[5px] ${
                  layoutMode === "list"
                    ? "bg-[var(--bg-app)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onLayoutModeChange("grid")}
                title="Grid view"
                className={`btn-desktop flex h-7 w-7 items-center justify-center rounded-[5px] ${
                  layoutMode === "grid"
                    ? "bg-[var(--bg-app)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {showFormatChips && (
            <select
              aria-label="Format filter"
              value={formatFilter}
              onChange={(e) =>
                onFormatFilterChange(e.target.value as FontFormat | "all")
              }
              className="btn-secondary h-8 px-2.5 text-[12px] font-normal outline-none"
            >
              <option value="all">All formats</option>
              <option value="ttf">TTF</option>
              <option value="otf">OTF</option>
              <option value="woff2">WOFF2</option>
              <option value="woff">WOFF</option>
              <option value="ttc">TTC</option>
            </select>
          )}

          <select
            aria-label="Sort fonts"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortOption)}
            className="btn-secondary h-8 px-2.5 text-[12px] font-normal outline-none"
          >
            <option value="name-asc">Name A–Z</option>
            <option value="name-desc">Name Z–A</option>
            <option value="active-first">Active First</option>
            <option value="recent">Recent</option>
            <option value="styles">Styles</option>
          </select>

          <button
            type="button"
            disabled={busyAction}
            onClick={onAddFolder}
            className="btn-desktop btn-primary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-semibold disabled:opacity-50"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Add Folder
          </button>
        </div>
      </div>

      {/* Row 2: Specimen Preview Bar */}
      <div className="relative flex h-10 items-center gap-3 border-t border-[var(--border-soft)] px-5">
        <div className="flex min-w-[200px] flex-1 items-center gap-2">
          <input
            type="text"
            value={preview.sampleText}
            onChange={(e) =>
              onPreviewChange({ ...preview, sampleText: e.target.value })
            }
            placeholder="Type specimen preview text..."
            className="h-7 w-full rounded-[6px] bg-transparent px-2 text-[13px] font-normal text-[var(--text-primary)] outline-none hover:bg-[var(--bg-control)] focus:bg-[var(--bg-control)]"
          />

          <div className="relative shrink-0">
            <select
              aria-label="Sample presets"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  onPreviewChange({ ...preview, sampleText: e.target.value });
                }
              }}
              className="btn-secondary h-7 appearance-none pr-6 pl-2.5 text-[12px] font-normal outline-none"
            >
              <option value="" disabled>
                Presets
              </option>
              {SAMPLE_PRESETS.map((preset) => (
                <option key={preset.label} value={preset.text}>
                  {preset.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-2 h-3 w-3 -translate-y-1/2 text-[var(--text-muted)]" />
          </div>
        </div>

        {/* Font size slider */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-normal text-[var(--text-muted)]">
            Size
          </span>
          <input
            type="range"
            min={14}
            max={96}
            step={1}
            value={preview.fontSize}
            onChange={(e) =>
              onPreviewChange({
                ...preview,
                fontSize: Number(e.target.value),
              })
            }
            className="h-1 w-24 cursor-pointer accent-[var(--accent)]"
          />
          <span className="w-9 text-right text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
            {preview.fontSize}px
          </span>
        </div>

        {/* Alignment */}
        <div className="flex h-7 items-center rounded-[7px] bg-[var(--bg-control)] p-0.5">
          {(
            [
              { key: "left", icon: AlignLeft },
              { key: "center", icon: AlignCenter },
              { key: "right", icon: AlignRight },
            ] as const
          ).map(({ key, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => onPreviewChange({ ...preview, align: key })}
              className={`btn-desktop flex h-6 w-6 items-center justify-center rounded-[5px] ${
                preview.align === key
                  ? "bg-[var(--bg-app)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
              title={`Align ${key}`}
            >
              <Icon className="h-3 w-3" />
            </button>
          ))}
        </div>

        {/* Spacing popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowTuning((v) => !v)}
            className={`btn-desktop inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12px] font-normal ${
              showTuning
                ? "border-[var(--accent-focus)] bg-[var(--accent-soft)] text-[var(--accent-link)]"
                : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            Spacing
          </button>

          {showTuning && (
            <div className="absolute top-full right-0 z-30 mt-2 w-60 rounded-[10px] border border-[var(--border)] bg-[var(--bg-surface)] p-3.5">
              <div className="space-y-3">
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>Line height</span>
                    <span className="tabular-nums">
                      {preview.lineHeight.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.9}
                    max={2.0}
                    step={0.05}
                    value={preview.lineHeight}
                    onChange={(e) =>
                      onPreviewChange({
                        ...preview,
                        lineHeight: Number(e.target.value),
                      })
                    }
                    className="h-1 w-full cursor-pointer accent-[var(--accent)]"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>Letter spacing</span>
                    <span className="tabular-nums">
                      {preview.letterSpacing.toFixed(2)}em
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.06}
                    max={0.25}
                    step={0.01}
                    value={preview.letterSpacing}
                    onChange={(e) =>
                      onPreviewChange({
                        ...preview,
                        letterSpacing: Number(e.target.value),
                      })
                    }
                    className="h-1 w-full cursor-pointer accent-[var(--accent)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onPreviewChange({
                      ...preview,
                      lineHeight: 1.3,
                      letterSpacing: 0,
                      fontSize: 36,
                      align: "left",
                    })
                  }
                  className="btn-desktop btn-secondary h-7 w-full text-[11px] font-normal"
                >
                  Reset typography
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
