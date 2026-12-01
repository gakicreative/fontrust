import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  FolderOpen,
  FolderPlus,
  Globe,
  KeyRound,
  Layers,
  Monitor,
  Moon,
  PanelLeftClose,
  Play,
  Plus,
  Power,
  RefreshCw,
  Settings,
  Sliders,
  Star,
  Sun,
  Trash2,
} from "lucide-react";
import type {
  FontCollection,
  ProviderView,
  SelectedView,
  SmartView,
  ThemeMode,
  WatchedFolder,
} from "../types/font";

interface SidebarProps {
  folders: WatchedFolder[];
  collections: FontCollection[];
  selectedView: SelectedView;
  smartCounts: {
    all: number;
    active: number;
    inactive: number;
    variable: number;
    favorites: number;
  };
  googleTotalCount: number;
  googleActiveCount: number;
  creativeCloudCount: number;
  adobeConnected: boolean;
  adobeKitsCount: number;
  theme: ThemeMode;
  busyAction: boolean;
  updateAvailableVersion?: string | null;
  onSelectView: (view: SelectedView) => void;
  onCollapse: () => void;
  onToggleTheme: () => void;
  onHideToTray: () => void;
  onAddFolder: () => void;
  onRemoveFolder: (folderId: string) => void;
  onRescanFolder: (folderId: string) => void;
  onToggleFolderActive: (folderId: string) => void;
  onCreateCollection: (
    name: string,
    color: string
  ) => Promise<FontCollection[] | null>;
  onDeleteCollection: (id: string) => void;
}

const SMART_ITEMS: { id: SmartView; label: string; icon: typeof Layers }[] = [
  { id: "all", label: "All Fonts", icon: Layers },
  { id: "active", label: "Active", icon: CheckCircle2 },
  { id: "inactive", label: "Inactive", icon: Power },
  { id: "variable", label: "Variable", icon: Sliders },
  { id: "favorites", label: "Favorites", icon: Star },
];

const COLLECTION_COLORS = [
  "#0066cc",
  "#1d1d1f",
  "#555555",
  "#7a7a7a",
  "#2997ff",
];

export function Sidebar({
  folders,
  collections,
  selectedView,
  smartCounts,
  googleTotalCount,
  googleActiveCount,
  creativeCloudCount,
  adobeConnected,
  adobeKitsCount,
  theme,
  busyAction,
  updateAvailableVersion,
  onSelectView,
  onCollapse,
  onToggleTheme,
  onHideToTray,
  onAddFolder,
  onRemoveFolder,
  onRescanFolder,
  onToggleFolderActive,
  onCreateCollection,
  onDeleteCollection,
}: SidebarProps) {
  const [creatingCol, setCreatingCol] = useState(false);
  const [colName, setColName] = useState("");
  const [colColor, setColColor] = useState(COLLECTION_COLORS[0]);
  const watchingCount = folders.filter((f) => f.exists).length;

  const isProviderSelected = (p: ProviderView) =>
    selectedView.kind === "provider" && selectedView.provider === p;

  return (
    <aside className="flex h-full w-[236px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-sidebar)] select-none">
      {/* App Header */}
      <div className="flex h-12 shrink-0 items-center justify-between px-3.5">
        <button
          type="button"
          onClick={() => onSelectView({ kind: "smart", view: "all" })}
          className="btn-desktop flex items-center gap-2 text-left"
        >
          <span className="text-[14px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            FontRust
          </span>
          {watchingCount > 0 && (
            <span
              title={`Watching ${watchingCount} ${
                watchingCount === 1 ? "folder" : "folders"
              } in real time`}
              className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
            />
          )}
        </button>

        <button
          type="button"
          onClick={onCollapse}
          title="Collapse sidebar"
          className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable Tree */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-2">
        {/* Library */}
        <div>
          <div className="mb-1 px-2 text-[10px] font-semibold tracking-[0.05em] text-[var(--text-muted)] uppercase">
            Library
          </div>
          <nav className="space-y-0.5">
            {SMART_ITEMS.map(({ id, label, icon: Icon }) => {
              const isSelected =
                selectedView.kind === "smart" && selectedView.view === id;
              const count = smartCounts[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectView({ kind: "smart", view: id })}
                  className={`btn-desktop flex h-8 w-full items-center justify-between rounded-[7px] px-2.5 text-left text-[13px] ${
                    isSelected
                      ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                      : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 opacity-85" />
                    {label}
                  </span>
                  <span className="text-[11px] font-normal text-[var(--text-muted)] tabular-nums">
                    {count}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => onSelectView({ kind: "playground" })}
              className={`btn-desktop flex h-8 w-full items-center justify-between rounded-[7px] px-2.5 text-left text-[13px] ${
                selectedView.kind === "playground"
                  ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                  : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Play className="h-3.5 w-3.5 opacity-85" />
                Playground
              </span>
              <span className="text-[10px] font-normal text-[var(--text-muted)]">
                CSS
              </span>
            </button>
          </nav>
        </div>

        {/* Providers */}
        <div>
          <div className="mb-1 px-2 text-[10px] font-semibold tracking-[0.05em] text-[var(--text-muted)] uppercase">
            Providers
          </div>
          <nav className="space-y-0.5">
            <button
              type="button"
              onClick={() =>
                onSelectView({ kind: "provider", provider: "google" })
              }
              className={`btn-desktop flex h-8 w-full items-center justify-between rounded-[7px] px-2.5 text-left text-[13px] ${
                isProviderSelected("google")
                  ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                  : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Globe className="h-3.5 w-3.5 opacity-85" />
                Google Fonts
              </span>
              <span className="text-[11px] font-normal text-[var(--text-muted)] tabular-nums">
                {googleActiveCount > 0
                  ? `${googleActiveCount} on`
                  : googleTotalCount > 0
                  ? googleTotalCount
                  : "—"}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onSelectView({ kind: "provider", provider: "system" })
              }
              className={`btn-desktop flex h-8 w-full items-center justify-between rounded-[7px] px-2.5 text-left text-[13px] ${
                isProviderSelected("system")
                  ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                  : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Monitor className="h-3.5 w-3.5 shrink-0 opacity-85" />
                <span className="truncate">System & Adobe CC</span>
              </span>
              {creativeCloudCount > 0 && (
                <span className="text-[11px] font-semibold text-[var(--accent-link)] tabular-nums">
                  {creativeCloudCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                onSelectView({ kind: "provider", provider: "adobe-kits" })
              }
              className={`btn-desktop flex h-8 w-full items-center justify-between rounded-[7px] px-2.5 text-left text-[13px] ${
                isProviderSelected("adobe-kits")
                  ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                  : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <KeyRound className="h-3.5 w-3.5 shrink-0 opacity-85" />
                <span className="truncate">Adobe Web Kits</span>
              </span>
              <span className="text-[11px] font-normal text-[var(--text-muted)]">
                {adobeConnected ? `${adobeKitsCount} kits` : "Setup"}
              </span>
            </button>
          </nav>
        </div>

        {/* Collections */}
        <div>
          <div className="mb-1 flex items-center justify-between px-2">
            <span className="text-[10px] font-semibold tracking-[0.05em] text-[var(--text-muted)] uppercase">
              Collections
            </span>
            <button
              type="button"
              onClick={() => setCreatingCol((v) => !v)}
              title="New collection"
              className="btn-desktop btn-ghost p-1 text-[var(--text-muted)] hover:text-[var(--accent-link)]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {creatingCol && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!colName.trim()) return;
                const res = await onCreateCollection(colName.trim(), colColor);
                if (res && res.length > 0) {
                  onSelectView({
                    kind: "collection",
                    collectionId: res[res.length - 1].id,
                  });
                }
                setColName("");
                setCreatingCol(false);
              }}
              className="mb-2 space-y-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg-surface)] p-2"
            >
              <input
                type="text"
                autoFocus
                value={colName}
                onChange={(e) => setColName(e.target.value)}
                placeholder="Collection name..."
                className="h-7 w-full rounded-[6px] border border-[var(--border)] bg-[var(--bg-app)] px-2 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-focus)]"
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {COLLECTION_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColColor(c)}
                      className={`h-3 w-3 rounded-full ${
                        colColor === c
                          ? "ring-2 ring-[var(--accent-focus)] ring-offset-1"
                          : ""
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="btn-desktop btn-primary px-2.5 py-1 text-[11px] font-semibold"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="space-y-0.5">
            {collections.map((col) => {
              const isSelected =
                selectedView.kind === "collection" &&
                selectedView.collectionId === col.id;
              return (
                <div
                  key={col.id}
                  className={`group flex h-8 items-center justify-between rounded-[7px] px-2.5 transition ${
                    isSelected
                      ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                      : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectView({
                        kind: "collection",
                        collectionId: col.id,
                      })
                    }
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left text-[13px]"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: col.color }}
                    />
                    <span className="truncate">{col.name}</span>
                  </button>
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums group-hover:hidden">
                    {col.items.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteCollection(col.id)}
                    title="Delete collection"
                    className="btn-desktop hidden rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] group-hover:inline-flex"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Watched Folders */}
        <div>
          <div className="mb-1 flex items-center justify-between px-2">
            <span className="text-[10px] font-semibold tracking-[0.05em] text-[var(--text-muted)] uppercase">
              Folders
            </span>
            <button
              type="button"
              disabled={busyAction}
              onClick={onAddFolder}
              title="Add watched folder"
              className="btn-desktop btn-ghost p-1 text-[var(--text-muted)] hover:text-[var(--accent-link)] disabled:opacity-50"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {folders.length === 0 ? (
              <div className="px-2.5 py-2 text-[12px] text-[var(--text-muted)]">
                No watched folders yet.
              </div>
            ) : (
              folders.map((folder) => {
                const isSelected =
                  selectedView.kind === "folder" &&
                  selectedView.folderId.toLowerCase() ===
                    folder.id.toLowerCase();
                const allActive =
                  folder.fontCount > 0 &&
                  folder.activeCount === folder.fontCount;
                const someActive =
                  folder.activeCount > 0 &&
                  folder.activeCount < folder.fontCount;

                return (
                  <div
                    key={folder.id}
                    className={`group flex h-8 items-center gap-2 rounded-[7px] px-2 transition ${
                      isSelected
                        ? "bg-[var(--accent-soft)] text-[var(--accent-link)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!folder.exists || folder.fontCount === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFolderActive(folder.id);
                      }}
                      title={
                        allActive
                          ? "Deactivate all fonts in folder"
                          : "Activate all fonts in folder"
                      }
                      className={`btn-desktop flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                        allActive
                          ? "border-[var(--accent)] bg-[var(--accent)]"
                          : someActive
                          ? "border-[var(--accent-link)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-strong)] hover:border-[var(--accent-link)]"
                      } disabled:cursor-not-allowed disabled:opacity-35`}
                    >
                      {someActive && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-link)]" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectView({ kind: "folder", folderId: folder.id })
                      }
                      title={folder.path}
                      className={`flex min-w-0 flex-1 items-center gap-2 text-left ${
                        isSelected ? "font-semibold" : "font-normal"
                      }`}
                    >
                      {folder.exists ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      )}
                      <span className="truncate text-[13px]">
                        {folder.name}
                      </span>
                    </button>

                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums group-hover:hidden">
                      {folder.fontCount}
                    </span>

                    <div className="hidden items-center gap-0.5 group-hover:flex">
                      <button
                        type="button"
                        onClick={() => onRescanFolder(folder.id)}
                        title="Rescan folder"
                        className="btn-desktop rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFolder(folder.id)}
                        title="Stop watching folder"
                        className="btn-desktop rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Utility Footer */}
      <div className="flex h-11 shrink-0 items-center justify-between border-t border-[var(--border)] px-2.5">
        <button
          type="button"
          onClick={() => onSelectView({ kind: "settings" })}
          className={`btn-desktop flex h-8 items-center gap-2 rounded-[7px] px-2.5 text-[13px] ${
            selectedView.kind === "settings"
              ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
              : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>Settings</span>
          {updateAvailableVersion && (
            <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-link)]">
              Update
            </span>
          )}
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onToggleTheme}
            title={
              theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
            }
            className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onHideToTray}
            title="Minimize to system tray (double-click tray icon to reopen)"
            className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
