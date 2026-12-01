import { useEffect, useState } from "react";
import { fontRefKeyMatch } from "../hooks/useFontLibrary";
import type {
  FontCollection,
  FontFamilyGroup,
  FontRef,
  LayoutMode,
  PlaygroundFontChoice,
  PreviewSettings,
} from "../types/font";
import { FontFamilyCard } from "./FontFamilyCard";

interface FontFamilyListProps {
  groups: FontFamilyGroup[];
  layoutMode: LayoutMode;
  preview: PreviewSettings;
  pendingFontIds: Set<string>;
  favorites: FontRef[];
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

const PAGE_SIZE = 48;

export function FontFamilyList({
  groups,
  layoutMode,
  preview,
  pendingFontIds,
  favorites,
  collections,
  onToggleFontsActive,
  onRevealInExplorer,
  onToggleFavorite,
  onUpdateCollectionItem,
  onCreateCollection,
  onOpenInPlayground,
}: FontFamilyListProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [groups]);

  const visibleGroups = groups.slice(0, visibleCount);
  const remaining = groups.length - visibleGroups.length;

  return (
    <div>
      <div
        className={
          layoutMode === "grid"
            ? "grid grid-cols-1 gap-3 p-5 md:grid-cols-2 xl:grid-cols-3"
            : ""
        }
      >
        {visibleGroups.map((group) => (
          <FontFamilyCard
            key={group.key}
            group={group}
            layoutMode={layoutMode}
            preview={preview}
            pendingFontIds={pendingFontIds}
            isFavorite={favorites.some((f) =>
              fontRefKeyMatch(f, "local", group.key)
            )}
            collections={collections}
            onToggleFontsActive={onToggleFontsActive}
            onRevealInExplorer={onRevealInExplorer}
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
            Load {Math.min(PAGE_SIZE, remaining)} more families ({remaining}{" "}
            remaining)
          </button>
        </div>
      )}
    </div>
  );
}
