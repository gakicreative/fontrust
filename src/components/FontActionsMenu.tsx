import { useState } from "react";
import { BookmarkPlus, Check, FolderPlus, Play, Star } from "lucide-react";
import { fontRefKeyMatch } from "../hooks/useFontLibrary";
import type {
  FontCollection,
  FontRef,
  PlaygroundFontChoice,
} from "../types/font";

interface FontActionsMenuProps {
  fontRef: FontRef;
  isFavorite: boolean;
  collections: FontCollection[];
  playgroundChoice?: PlaygroundFontChoice;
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
  onOpenInPlayground?: (choice: PlaygroundFontChoice) => void;
}

export function FontActionsMenu({
  fontRef,
  isFavorite,
  collections,
  playgroundChoice,
  onToggleFavorite,
  onUpdateCollectionItem,
  onCreateCollection,
  onOpenInPlayground,
}: FontActionsMenuProps) {
  const [openMenu, setOpenMenu] = useState(false);
  const [newName, setNewName] = useState("");

  const inAnyCollection = collections.some((col) =>
    col.items.some((item) =>
      fontRefKeyMatch(item, fontRef.source, fontRef.key)
    )
  );

  return (
    <div className="relative flex items-center gap-0.5">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(fontRef);
        }}
        title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
        className={`btn-desktop rounded-[6px] p-1.5 ${
          isFavorite
            ? "text-[var(--accent-link)]"
            : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        }`}
      >
        <Star
          className={`h-3.5 w-3.5 ${
            isFavorite ? "fill-[var(--accent-link)]" : ""
          }`}
        />
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpenMenu((v) => !v);
        }}
        title="Add to collection"
        className={`btn-desktop rounded-[6px] p-1.5 ${
          inAnyCollection
            ? "text-[var(--accent-link)]"
            : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        }`}
      >
        <BookmarkPlus className="h-3.5 w-3.5" />
      </button>

      {playgroundChoice && onOpenInPlayground && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenInPlayground(playgroundChoice);
          }}
          title="Test in Playground"
          className="btn-desktop rounded-[6px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-link)]"
        >
          <Play className="h-3.5 w-3.5" />
        </button>
      )}

      {openMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-full right-0 z-40 mt-1.5 w-56 rounded-[10px] border border-[var(--border)] bg-[var(--bg-surface)] p-2.5"
        >
          <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-semibold tracking-[0.04em] text-[var(--text-muted)] uppercase">
            <span>Collections</span>
            <button
              type="button"
              onClick={() => setOpenMenu(false)}
              className="btn-desktop text-[11px] font-normal normal-case text-[var(--accent-link)] hover:underline"
            >
              Done
            </button>
          </div>

          <div className="max-h-36 space-y-0.5 overflow-y-auto">
            {collections.length === 0 ? (
              <div className="px-1.5 py-2 text-[12px] text-[var(--text-muted)]">
                No collections yet.
              </div>
            ) : (
              collections.map((col) => {
                const checked = col.items.some((i) =>
                  fontRefKeyMatch(i, fontRef.source, fontRef.key)
                );
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() =>
                      onUpdateCollectionItem(col.id, fontRef, !checked)
                    }
                    className="btn-desktop flex w-full items-center justify-between rounded-[6px] px-2 py-1 text-left text-[12px] font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: col.color }}
                      />
                      <span className="truncate">{col.name}</span>
                    </span>
                    {checked && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-link)]" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const trimmed = newName.trim();
              if (!trimmed) return;
              const created = await onCreateCollection(trimmed, "#0066cc");
              if (created && created.length > 0) {
                const newest = created[created.length - 1];
                onUpdateCollectionItem(newest.id, fontRef, true);
              }
              setNewName("");
            }}
            className="mt-2 flex items-center gap-1.5 border-t border-[var(--border)] pt-2"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New collection..."
              className="h-7 min-w-0 flex-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg-app)] px-2 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-focus)]"
            />
            <button
              type="submit"
              className="btn-desktop btn-primary p-1.5"
              title="Create and add"
            >
              <FolderPlus className="h-3 w-3" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
