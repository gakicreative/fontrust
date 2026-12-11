import { useState } from "react";
import {
  ArrowDownToLine,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Globe,
  KeyRound,
  Layers,
  Monitor,
  Power,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { formatBytes } from "../lib/fontLoader";
import { openExternalUrl } from "../lib/tauri";
import type { AppUpdateState } from "../lib/updater";
import type {
  AdobeKit,
  AdobeStatus,
  AiBridgeStatus,
  AppSettings,
  ThemeMode,
  WatchedFolder,
} from "../types/font";

interface SettingsViewProps {
  settings: AppSettings;
  theme: ThemeMode;
  folders: WatchedFolder[];
  googleCount: number;
  googleActiveCount: number;
  googleCacheBytes: number;
  googleLoading: boolean;
  creativeCloudCount: number;
  systemTotalFaces: number;
  systemLoading: boolean;
  adobeStatus: AdobeStatus;
  adobeKits: AdobeKit[];
  adobeLoading: boolean;
  updateState: AppUpdateState;
  aiBridgeStatus: AiBridgeStatus | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSetTheme: (theme: ThemeMode) => void;
  onHideToTray: () => void;
  onQuitApp: () => void;
  onCheckForUpdates: () => void;
  onInstallUpdate: () => void;
  onSyncAiBridge: () => void;
  onOpenAiBridgeFolder: () => void;
  onAddFolder: () => void;
  onRescanFolder: (folderId: string) => void;
  onRemoveFolder: (folderId: string) => void;
  onSyncGoogle: () => void;
  onClearGoogleCache: () => void;
  onRefreshSystem: () => void;
  onConnectAdobe: (token: string) => Promise<void>;
  onDisconnectAdobe: () => Promise<void>;
  onRefreshAdobe: () => Promise<void>;
  onOpenView: (provider: "google" | "system" | "adobe-kits") => void;
}

export function SettingsView({
  settings,
  theme,
  folders,
  googleCount,
  googleActiveCount,
  googleCacheBytes,
  googleLoading,
  creativeCloudCount,
  systemTotalFaces,
  systemLoading,
  adobeStatus,
  adobeKits,
  adobeLoading,
  updateState,
  aiBridgeStatus,
  onUpdateSettings,
  onSetTheme,
  onHideToTray,
  onQuitApp,
  onCheckForUpdates,
  onInstallUpdate,
  onSyncAiBridge,
  onOpenAiBridgeFolder,
  onAddFolder,
  onRescanFolder,
  onRemoveFolder,
  onSyncGoogle,
  onClearGoogleCache,
  onRefreshSystem,
  onConnectAdobe,
  onDisconnectAdobe,
  onRefreshAdobe,
  onOpenView,
}: SettingsViewProps) {
  const [tab, setTab] = useState<"general" | "integrations" | "about">(
    "integrations"
  );
  const [adobeToken, setAdobeToken] = useState("");
  const [adobeErr, setAdobeErr] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Top header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--bg-surface)] px-6">
        <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
          Settings & Integrations
        </h1>

        <div className="flex items-center rounded-[7px] bg-[var(--bg-control)] p-0.5">
          {(
            [
              { id: "integrations", label: "Integrations" },
              { id: "general", label: "General & Updates" },
              { id: "about", label: "Shortcuts & About" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`btn-desktop rounded-[5px] px-3 py-1 text-[12px] ${
                tab === item.id
                  ? "bg-[var(--bg-app)] font-semibold text-[var(--text-primary)]"
                  : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-3xl space-y-5">
          {tab === "general" && (
            <>
              {/* Appearance */}
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Appearance
                </h2>
                <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                  Switch between FontRust Light and Dark surfaces.
                </p>

                <div className="mt-4 flex items-center justify-between">
                  <span className="text-[13px] text-[var(--text-secondary)]">
                    Interface theme
                  </span>
                  <div className="flex rounded-[7px] bg-[var(--bg-control)] p-0.5">
                    {(["light", "dark"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onSetTheme(mode)}
                        className={`btn-desktop rounded-[5px] px-3 py-1 text-[12px] capitalize ${
                          theme === mode
                            ? "bg-[var(--bg-app)] font-semibold text-[var(--text-primary)]"
                            : "font-normal text-[var(--text-muted)]"
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Background & System Tray */}
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Background & System Tray
                </h2>
                <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                  Keep watched folders and active fonts running quietly in the
                  Windows tray. Double-click the tray icon anytime to reopen
                  FontRust instantly.
                </p>

                <div className="mt-4 divide-y divide-[var(--border-soft)]">
                  <SettingToggleRow
                    title="Minimize to system tray when closing window"
                    description="Clicking the window close button (X) hides FontRust to the notification area instead of exiting."
                    checked={settings.minimizeToTray}
                    onChange={(v) => onUpdateSettings({ minimizeToTray: v })}
                  />

                  <SettingToggleRow
                    title="Hide to system tray when minimizing"
                    description="Also tuck the taskbar window into the system tray whenever you click Minimize."
                    checked={settings.minimizeOnMinimize}
                    onChange={(v) =>
                      onUpdateSettings({ minimizeOnMinimize: v })
                    }
                  />

                  <SettingToggleRow
                    title="Deactivate temporary fonts when quitting"
                    description="Automatically unloads temporary Windows font handles when you quit FontRust from the tray menu."
                    checked={settings.deactivateOnExit}
                    onChange={(v) => onUpdateSettings({ deactivateOnExit: v })}
                  />
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] pt-4">
                  <button
                    type="button"
                    onClick={onHideToTray}
                    className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-semibold"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                    Minimize to Tray Now
                  </button>

                  <button
                    type="button"
                    onClick={onQuitApp}
                    className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal"
                  >
                    <Power className="h-3.5 w-3.5" />
                    Quit FontRust
                  </button>
                </div>
              </section>

              {/* Software Updates */}
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                      Software Updates
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                      Current version: v{updateState.currentVersion}
                      {updateState.lastCheckedAt
                        ? ` · Checked at ${updateState.lastCheckedAt}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={
                        updateState.status === "checking" ||
                        updateState.status === "downloading"
                      }
                      onClick={onCheckForUpdates}
                      className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          updateState.status === "checking" ? "animate-spin" : ""
                        }`}
                      />
                      {updateState.status === "checking"
                        ? "Checking..."
                        : "Check for Updates"}
                    </button>

                    {(updateState.status === "available" ||
                      updateState.status === "downloading") && (
                      <button
                        type="button"
                        disabled={updateState.status === "downloading"}
                        onClick={onInstallUpdate}
                        className="btn-desktop btn-primary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-semibold disabled:opacity-50"
                      >
                        <ArrowDownToLine className="h-3.5 w-3.5" />
                        {updateState.status === "downloading"
                          ? "Downloading..."
                          : `Install v${updateState.availableVersion}`}
                      </button>
                    )}
                  </div>
                </div>

                {updateState.status === "up-to-date" && (
                  <div className="mt-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] px-3.5 py-2.5 text-[12px] text-[var(--text-secondary)]">
                    FontRust v{updateState.currentVersion} is the latest version.
                  </div>
                )}

                {updateState.status === "available" && (
                  <div className="mt-3 rounded-[8px] border border-[var(--border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-[12px]">
                    <div className="font-semibold text-[var(--accent-link)]">
                      Version v{updateState.availableVersion} is ready to install
                    </div>
                    {updateState.releaseNotes && (
                      <p className="mt-1 whitespace-pre-line text-[var(--text-secondary)]">
                        {updateState.releaseNotes}
                      </p>
                    )}
                  </div>
                )}

                {updateState.status === "downloading" && (
                  <div className="mt-3 space-y-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] px-3.5 py-2.5 text-[12px]">
                    <div className="flex items-center justify-between text-[var(--text-secondary)]">
                      <span>Downloading update package...</span>
                      <span className="tabular-nums">
                        {updateState.totalBytes && updateState.totalBytes > 0
                          ? `${Math.round(
                              (updateState.downloadedBytes /
                                updateState.totalBytes) *
                                100
                            )}%`
                          : formatBytes(updateState.downloadedBytes)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-control)]">
                      <div
                        className="h-full bg-[var(--accent)] transition-all"
                        style={{
                          width:
                            updateState.totalBytes && updateState.totalBytes > 0
                              ? `${Math.min(
                                  100,
                                  Math.round(
                                    (updateState.downloadedBytes /
                                      updateState.totalBytes) *
                                      100
                                  )
                                )}%`
                              : "40%",
                        }}
                      />
                    </div>
                  </div>
                )}

                {updateState.status === "error" && updateState.errorMessage && (
                  <div className="mt-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] px-3.5 py-2.5 text-[12px] text-[var(--text-secondary)]">
                    Unable to reach update server: {updateState.errorMessage}
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-[12px]">
                  <span className="text-[var(--text-muted)]">
                    Signed releases published on GitHub Releases
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void openExternalUrl(
                        "https://github.com/gakicreative/fontrust/releases"
                      )
                    }
                    className="btn-desktop inline-flex items-center gap-1 font-semibold text-[var(--accent-link)] hover:underline"
                  >
                    View Releases
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              </section>
            </>
          )}

          {tab === "integrations" && (
            <>
              {/* Desktop Apps (Figma / CapCut / DirectWrite) & AI Agents Bridge */}
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Layers className="h-4 w-4 text-[var(--accent-link)]" />
                    <div>
                      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Figma, CapCut & AI Agents Bridge
                      </h2>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        {aiBridgeStatus
                          ? `${aiBridgeStatus.activeFamilyCount} active ${
                              aiBridgeStatus.activeFamilyCount === 1
                                ? "family"
                                : "families"
                            } · ${aiBridgeStatus.userRegisteredCount} registered for DirectWrite`
                          : "Exposes active fonts to Windows DirectWrite apps and AI coding agents"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onSyncAiBridge}
                      className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Resync Now
                    </button>
                    <button
                      type="button"
                      onClick={onOpenAiBridgeFolder}
                      className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Open Bridge Folder
                    </button>
                  </div>
                </div>

                <div className="mt-4 border-t border-[var(--border-soft)] pt-4">
                  <SettingToggleRow
                    title="Register fonts for Figma, CapCut & browsers (DirectWrite)"
                    description="Also links activated fonts into Windows per-user Fonts & HKCU Registry (no Admin required) so Figma, CapCut, Chromium, and HyperFrames can detect them."
                    checked={settings.registerUserFonts}
                    onChange={(v) =>
                      onUpdateSettings({ registerUserFonts: v })
                    }
                  />
                </div>

                {aiBridgeStatus && (
                  <div className="mt-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] p-3 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">
                        AI Agents Manifest & @font-face CSS
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const promptText = `Read FontRust's active font library before choosing or loading fonts:\n- JSON manifest: ${aiBridgeStatus.manifestPath}\n- @font-face CSS: ${aiBridgeStatus.cssPath}\n- Markdown summary: ${aiBridgeStatus.markdownPath}`;
                          void navigator.clipboard.writeText(promptText);
                          setCopiedPrompt(true);
                          window.setTimeout(() => setCopiedPrompt(false), 2000);
                        }}
                        className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1.5 px-2.5 text-[11px] font-semibold"
                      >
                        {copiedPrompt ? (
                          <>
                            <Check className="h-3 w-3 text-[var(--accent-link)]" />
                            Copied AI Prompt
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy AI Prompt
                          </>
                        )}
                      </button>
                    </div>
                    <div className="mt-1.5 space-y-0.5 text-[11px] text-[var(--text-muted)]">
                      <div className="truncate">
                        JSON: <code>{aiBridgeStatus.manifestPath}</code>
                      </div>
                      <div className="truncate">
                        CSS: <code>{aiBridgeStatus.cssPath}</code>
                      </div>
                    </div>
                  </div>
                )}

                <p className="mt-3 text-[11px] text-[var(--text-muted)]">
                  Tip: Figma Desktop and CapCut cache the OS font list at
                  startup. After activating new fonts, reload your Figma tab or
                  reopen CapCut to refresh its font picker.
                </p>
              </section>

              {/* 1. Local Watched Folders */}
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <FolderOpen className="h-4 w-4 text-[var(--accent-link)]" />
                    <div>
                      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Local Watched Folders
                      </h2>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        {folders.length > 0
                          ? `Watching ${folders.filter((f) => f.exists).length} active ${
                              folders.length === 1 ? "folder" : "folders"
                            } in real time`
                          : "No watched folders configured"}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onAddFolder}
                    className="btn-desktop btn-primary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-semibold"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    Add Folder
                  </button>
                </div>

                {folders.length > 0 && (
                  <div className="mt-3 divide-y divide-[var(--border-soft)] rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)]">
                    {folders.map((folder) => (
                      <div
                        key={folder.id}
                        className="flex items-center justify-between gap-3 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                              {folder.name}
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {folder.fontCount} fonts · {folder.activeCount}{" "}
                              active
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-[var(--text-muted)]">
                            {folder.path}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onRescanFolder(folder.id)}
                            title="Rescan folder"
                            className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFolder(folder.id)}
                            title="Remove watch"
                            className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 2. Google Fonts */}
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Globe className="h-4 w-4 text-[var(--accent-link)]" />
                    <div>
                      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Google Fonts (Fontsource CDN)
                      </h2>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        {googleCount > 0
                          ? `${googleCount} families indexed · ${googleActiveCount} active · Cache ${formatBytes(
                              googleCacheBytes
                            )}`
                          : "Ready (no API key required)"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onSyncGoogle}
                      disabled={googleLoading}
                      className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          googleLoading ? "animate-spin" : ""
                        }`}
                      />
                      Sync Catalog
                    </button>

                    {googleCacheBytes > 0 && (
                      <button
                        type="button"
                        onClick={onClearGoogleCache}
                        className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear Cache
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenView("google")}
                      className="btn-desktop btn-ghost h-8 px-2.5 text-[12px] font-semibold text-[var(--accent-link)]"
                    >
                      Open
                    </button>
                  </div>
                </div>
              </section>

              {/* 3. Windows & Adobe Creative Cloud (Hybrid) */}
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Monitor className="h-4 w-4 text-[var(--accent-link)]" />
                    <div>
                      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Windows & Adobe Creative Cloud (Hybrid)
                      </h2>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        Listening to Windows WM_FONTCHANGE ·{" "}
                        {systemTotalFaces > 0
                          ? `${systemTotalFaces} system styles (${creativeCloudCount} Creative Cloud / session)`
                          : "Enumerates on demand or when Creative Cloud changes"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onRefreshSystem}
                      disabled={systemLoading}
                      className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          systemLoading ? "animate-spin" : ""
                        }`}
                      />
                      Scan Now
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        openExternalUrl("https://fonts.adobe.com/my_fonts")
                      }
                      className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal"
                    >
                      Adobe Portal
                      <ExternalLink className="h-3 w-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenView("system")}
                      className="btn-desktop btn-ghost h-8 px-2.5 text-[12px] font-semibold text-[var(--accent-link)]"
                    >
                      Open
                    </button>
                  </div>
                </div>
              </section>

              {/* 4. Adobe Fonts Web Projects (Typekit API) */}
              <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="h-4 w-4 text-[var(--accent-link)]" />
                    <div>
                      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Adobe Fonts Web Projects (Typekit API)
                      </h2>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        {adobeStatus.connected
                          ? `Connected (${adobeStatus.maskedToken ?? "token"}) · ${adobeKits.length} web ${
                              adobeKits.length === 1 ? "kit" : "kits"
                            }`
                          : "Not connected — connect with your Adobe API token"}
                      </p>
                    </div>
                  </div>

                  {adobeStatus.connected ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onRefreshAdobe}
                        disabled={adobeLoading}
                        className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            adobeLoading ? "animate-spin" : ""
                          }`}
                        />
                        Sync Kits
                      </button>
                      <button
                        type="button"
                        onClick={onDisconnectAdobe}
                        className="btn-desktop btn-secondary h-8 px-3 text-[12px] font-normal"
                      >
                        Disconnect
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenView("adobe-kits")}
                        className="btn-desktop btn-ghost h-8 px-2.5 text-[12px] font-semibold text-[var(--accent-link)]"
                      >
                        Open
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        openExternalUrl("https://fonts.adobe.com/account/tokens")
                      }
                      className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-normal"
                    >
                      Get API Token
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {!adobeStatus.connected && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setAdobeErr(null);
                      try {
                        await onConnectAdobe(adobeToken);
                        setAdobeToken("");
                      } catch (err) {
                        setAdobeErr(String(err));
                      }
                    }}
                    className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] pt-3"
                  >
                    <input
                      type="password"
                      value={adobeToken}
                      onChange={(e) => setAdobeToken(e.target.value)}
                      placeholder="Paste Adobe Fonts API token..."
                      className="h-8 min-w-[220px] flex-1 rounded-[7px] border border-[var(--border)] bg-[var(--bg-app)] px-3 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-focus)]"
                    />
                    <button
                      type="submit"
                      disabled={adobeLoading || !adobeToken.trim()}
                      className="btn-desktop btn-primary h-8 px-3.5 text-[12px] font-semibold disabled:opacity-50"
                    >
                      {adobeLoading ? "Connecting..." : "Connect"}
                    </button>
                    {adobeErr && (
                      <div className="w-full text-[12px] text-[var(--text-primary)]">
                        {adobeErr}
                      </div>
                    )}
                  </form>
                )}
              </section>
            </>
          )}

          {tab === "about" && (
            <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                FontRust v{updateState.currentVersion}
              </h2>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                Built with Rust, Tauri v2, React, and TypeScript. Zero font
                duplication with real-time OS folder watching and temporary
                Windows GDI activation.
              </p>

              <div className="mt-4 divide-y divide-[var(--border-soft)] rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] text-[12px]">
                {[
                  ["Focus font search", "Ctrl + K"],
                  ["Inspect styles & waterfall", "Click any font row"],
                  ["Keep running in background", "Close (X) or Tray button"],
                  ["Reopen from background", "Double-click System Tray icon"],
                  ["Quick tray menu", "Right-click System Tray icon"],
                ].map(([label, shortcut]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between px-3.5 py-2.5"
                  >
                    <span className="text-[var(--text-secondary)]">{label}</span>
                    <code className="rounded bg-[var(--bg-badge)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                      {shortcut}
                    </code>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function SettingToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div>
        <div className="text-[13px] font-semibold text-[var(--text-primary)]">
          {title}
        </div>
        <div className="mt-0.5 text-[12px] text-[var(--text-muted)]">
          {description}
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`btn-desktop relative inline-flex h-5 w-9 shrink-0 items-center rounded-full ${
          checked ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
            checked ? "translate-x-4.5" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}
