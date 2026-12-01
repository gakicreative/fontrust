import { FolderPlus, Globe } from "lucide-react";

interface EmptyStateProps {
  hasFolders: boolean;
  hasSearchOrFilter: boolean;
  onAddFolder: () => void;
  onOpenGoogleFonts: () => void;
  onClearFilters: () => void;
}

export function EmptyState({
  hasFolders,
  hasSearchOrFilter,
  onAddFolder,
  onOpenGoogleFonts,
  onClearFilters,
}: EmptyStateProps) {
  if (hasFolders && hasSearchOrFilter) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center">
        <div className="max-w-sm space-y-3">
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            No matching fonts
          </h2>
          <p className="text-[13px] leading-[1.45] font-normal text-[var(--text-muted)]">
            Try clearing your search query, format filter, or switching back to
            All Fonts.
          </p>
          <button
            type="button"
            onClick={onClearFilters}
            className="btn-desktop btn-secondary px-4 py-1.5 text-[13px] font-semibold"
          >
            Reset filters
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
      <div className="max-w-md space-y-4">
        <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Add a font folder to start watching
        </h2>
        <p className="text-[13px] leading-[1.5] font-normal text-[var(--text-secondary)]">
          Fonts stay in place with zero copying. Changes on disk sync in real
          time, and you can activate any family in Windows with one click.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onAddFolder}
            className="btn-desktop btn-primary inline-flex h-9 items-center gap-2 px-4 text-[13px] font-semibold"
          >
            <FolderPlus className="h-4 w-4" />
            Add Watched Folder
          </button>

          <button
            type="button"
            onClick={onOpenGoogleFonts}
            className="btn-desktop btn-secondary inline-flex h-9 items-center gap-2 px-4 text-[13px] font-normal"
          >
            <Globe className="h-4 w-4" />
            Browse Google Fonts
          </button>
        </div>
      </div>
    </div>
  );
}
