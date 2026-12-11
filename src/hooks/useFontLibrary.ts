import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fontLoader } from "../lib/fontLoader";
import {
  checkAppUpdate,
  downloadAndInstallAppUpdate,
  readAppVersion,
  type AppUpdateState,
  type PendingUpdateHandle,
} from "../lib/updater";
import {
  addWatchedFolder,
  adobeAddFamilyToKit,
  adobeConnect,
  adobeDisconnect,
  adobeGetStatus,
  adobeListKits,
  adobePublishKit,
  adobeRemoveFamilyFromKit,
  createCollection,
  deleteCollection,
  getAiBridgeStatus,
  getLibrary,
  googleClearCache,
  googleGetCatalog,
  googleSetVariantsActive,
  hideToTray,
  listenLibraryDelta,
  listenOpenSettings,
  listenSystemFontsChanged,
  openAiBridgeFolder,
  pickFolder,
  quitApp,
  removeWatchedFolder,
  renameCollection,
  rescanFolder,
  revealInExplorer,
  setFontsActive,
  setSettings,
  syncAiBridgeNow,
  systemGetFonts,
  toggleFavorite,
  updateCollectionItem,
} from "../lib/tauri";
import type {
  ActivityNotice,
  AdobeKit,
  AdobeStatus,
  AiBridgeStatus,
  AppSettings,
  FontCollection,
  FontFaceRecord,
  FontFamilyGroup,
  FontFormat,
  FontRef,
  FontSource,
  GoogleFontFamily,
  GoogleVariantRequest,
  LayoutMode,
  PlaygroundBlock,
  PlaygroundFontChoice,
  PreviewSettings,
  SelectedView,
  SortOption,
  SystemFontFamily,
  ThemeMode,
  WatchedFolder,
} from "../types/font";

export const SAMPLE_PRESETS = [
  {
    label: "Pangram (EN)",
    text: "The quick brown fox jumps over the lazy dog 0123456789",
  },
  {
    label: "Pangrama (PT)",
    text: "Zebras caolhas de Java querem passar fax para moças gigantes de New York",
  },
  {
    label: "Display Headline",
    text: "Typography is the craft of endowing human language with durable visual form",
  },
  {
    label: "Alphabet & Numerals",
    text: "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !@#$%&*",
  },
];

const DEFAULT_PLAYGROUND_BLOCKS: PlaygroundBlock[] = [
  {
    id: "h1",
    label: "H1",
    text: "Typography shapes voice, rhythm, and clarity.",
    font: null,
    weight: 600,
    italic: false,
    size: 56,
    lineHeight: 1.07,
    letterSpacing: -0.015,
    color: "#1d1d1f",
    align: "left",
  },
  {
    id: "h2",
    label: "H2",
    text: "Compare local libraries, Google Fonts, and Adobe Creative Cloud side by side.",
    font: null,
    weight: 400,
    italic: false,
    size: 28,
    lineHeight: 1.14,
    letterSpacing: 0.007,
    color: "#333333",
    align: "left",
  },
  {
    id: "body",
    label: "Body",
    text: "FontRust watches your typography directories in real time without duplicating files. Activate any local or Google font family temporarily in Windows, organize cross-provider collections, and export production CSS directly from this playground.",
    font: null,
    weight: 400,
    italic: false,
    size: 17,
    lineHeight: 1.47,
    letterSpacing: -0.022,
    color: "#1d1d1f",
    align: "left",
  },
];

function choosePreviewFace(variants: FontFaceRecord[]): FontFaceRecord {
  const regular = variants.find((v) => v.weight === 400 && !v.isItalic);
  if (regular) return regular;

  const nonItalic = variants.filter((v) => !v.isItalic);
  if (nonItalic.length > 0) {
    return [...nonItalic].sort(
      (a, b) => Math.abs(a.weight - 400) - Math.abs(b.weight - 400)
    )[0];
  }
  return variants[0];
}

export function fontRefKeyMatch(a: FontRef, source: FontSource, key: string): boolean {
  return a.source === source && a.key.toLowerCase() === key.toLowerCase();
}

export function useFontLibrary() {
  const [folders, setFolders] = useState<WatchedFolder[]>([]);
  const [fonts, setFonts] = useState<FontFaceRecord[]>([]);
  const [favorites, setFavorites] = useState<FontRef[]>([]);
  const [collections, setCollections] = useState<FontCollection[]>([]);
  const [settings, setAppSettings] = useState<AppSettings>({
    deactivateOnExit: true,
    minimizeToTray: true,
    minimizeOnMinimize: false,
    registerUserFonts: true,
  });
  const [aiBridgeStatus, setAiBridgeStatus] = useState<AiBridgeStatus | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [pendingFontIds, setPendingFontIds] = useState<Set<string>>(new Set());

  const [selectedView, setSelectedView] = useState<SelectedView>({
    kind: "smart",
    view: "all",
  });
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("list");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<FontFormat | "all">("all");
  const [sortBy, setSortBy] = useState<SortOption>("name-asc");
  const [theme, setTheme] = useState<ThemeMode>("light");

  const [preview, setPreview] = useState<PreviewSettings>({
    sampleText: SAMPLE_PRESETS[0].text,
    fontSize: 36,
    lineHeight: 1.3,
    letterSpacing: 0,
    align: "left",
  });

  // Phase 1: Google Fonts state
  const [googleFamilies, setGoogleFamilies] = useState<GoogleFontFamily[]>([]);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleLoadedOnce, setGoogleLoadedOnce] = useState(false);
  const [googleCacheBytes, setGoogleCacheBytes] = useState(0);
  const [googlePendingIds, setGooglePendingIds] = useState<Set<string>>(
    new Set()
  );

  // Phase 2: System & Creative Cloud state
  const [systemFamilies, setSystemFamilies] = useState<SystemFontFamily[]>([]);
  const [systemTotalFaces, setSystemTotalFaces] = useState(0);
  const [creativeCloudCount, setCreativeCloudCount] = useState(0);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemLoadedOnce, setSystemLoadedOnce] = useState(false);

  // Phase 3: Adobe Web Kits state
  const [adobeStatus, setAdobeStatus] = useState<AdobeStatus>({
    connected: false,
    maskedToken: null,
  });
  const [adobeKits, setAdobeKits] = useState<AdobeKit[]>([]);
  const [adobeLoading, setAdobeLoading] = useState(false);

  // Phase 4: Playground state
  const [playgroundBlocks, setPlaygroundBlocks] = useState<PlaygroundBlock[]>(
    DEFAULT_PLAYGROUND_BLOCKS
  );
  const [playgroundBg, setPlaygroundBg] = useState("#ffffff");
  const [playgroundMaxWidth, setPlaygroundMaxWidth] = useState(820);
  const [activePlaygroundBlockId, setActivePlaygroundBlockId] = useState<
    "h1" | "h2" | "body"
  >("h1");

  const [notices, setNotices] = useState<ActivityNotice[]>([]);

  const [updateState, setUpdateState] = useState<AppUpdateState>({
    currentVersion: "0.2.0",
    status: "idle",
    downloadedBytes: 0,
  });
  const pendingUpdateRef = useRef<PendingUpdateHandle | null>(null);

  const pushNotice = useCallback(
    (kind: ActivityNotice["kind"], title: string, detail?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setNotices((prev) => [
        ...prev.slice(-3),
        { id, kind, title, detail, timestamp: Date.now() },
      ]);
      window.setTimeout(() => {
        setNotices((prev) => prev.filter((n) => n.id !== id));
      }, 4200);
    },
    []
  );

  const dismissNotice = useCallback((id: string) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const refreshSystemFonts = useCallback(
    async (silent = false) => {
      if (!silent) setSystemLoading(true);
      try {
        const res = await systemGetFonts();
        setSystemFamilies(res.families);
        setSystemTotalFaces(res.totalFaces);
        setCreativeCloudCount(res.creativeCloudCount);
        setSystemLoadedOnce(true);
      } catch (err) {
        if (!silent) {
          pushNotice("error", "Failed loading system fonts", String(err));
        }
      } finally {
        if (!silent) setSystemLoading(false);
      }
    },
    [pushNotice]
  );

  const loadGoogleCatalog = useCallback(
    async (forceRefresh = false) => {
      setGoogleLoading(true);
      try {
        const res = await googleGetCatalog(forceRefresh);
        setGoogleFamilies(res.families);
        setGoogleCacheBytes(res.cacheSizeBytes);
        setGoogleLoadedOnce(true);
        if (forceRefresh) {
          pushNotice(
            "info",
            "Google Fonts catalog refreshed",
            `${res.families.length} families available`
          );
        }
      } catch (err) {
        pushNotice("error", "Failed loading Google Fonts catalog", String(err));
      } finally {
        setGoogleLoading(false);
      }
    },
    [pushNotice]
  );

  const refreshAdobeState = useCallback(async () => {
    try {
      const status = await adobeGetStatus();
      setAdobeStatus(status);
      if (status.connected) {
        setAdobeLoading(true);
        const kits = await adobeListKits();
        setAdobeKits(kits);
      } else {
        setAdobeKits([]);
      }
    } catch (err) {
      pushNotice("error", "Adobe Fonts connection warning", String(err));
    } finally {
      setAdobeLoading(false);
    }
  }, [pushNotice]);

  useEffect(() => {
    let mounted = true;
    getLibrary()
      .then((snapshot) => {
        if (!mounted) return;
        setFolders(snapshot.folders);
        setFonts(snapshot.fonts);
        setAppSettings(snapshot.settings);
        setFavorites(snapshot.favorites ?? []);
        setCollections(snapshot.collections ?? []);
      })
      .catch((err) => {
        if (!mounted) return;
        pushNotice("error", "Failed to load font library", String(err));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    // Check Adobe status silently on startup (no network if disconnected).
    adobeGetStatus()
      .then((st) => {
        if (!mounted) return;
        setAdobeStatus(st);
        if (st.connected) {
          adobeListKits()
            .then((kits) => {
              if (mounted) setAdobeKits(kits);
            })
            .catch(() => {});
        }
      })
      .catch(() => {});

    let unlistenDelta: (() => void) | null = null;
    listenLibraryDelta((delta) => {
      for (const removedId of delta.removedIds) {
        fontLoader.evictFont(removedId);
      }
      for (const updatedFace of delta.updated) {
        fontLoader.evictFont(updatedFace.id);
      }

      setFolders(delta.folders);
      setFonts((prev) => {
        const map = new Map<string, FontFaceRecord>();
        for (const f of prev) map.set(f.id, f);
        for (const id of delta.removedIds) map.delete(id);
        for (const f of delta.added) map.set(f.id, f);
        for (const f of delta.updated) map.set(f.id, f);
        return Array.from(map.values());
      });

      const parts: string[] = [];
      if (delta.added.length > 0) parts.push(`+${delta.added.length} added`);
      if (delta.updated.length > 0) parts.push(`${delta.updated.length} updated`);
      if (delta.removedIds.length > 0)
        parts.push(`-${delta.removedIds.length} removed`);
      if (parts.length > 0) {
        pushNotice("delta", "Live folder sync", parts.join(" · "));
      }
    }).then((fn) => {
      unlistenDelta = fn;
    });

    let unlistenSystem: (() => void) | null = null;
    listenSystemFontsChanged(() => {
      refreshSystemFonts(true);
      pushNotice(
        "delta",
        "System / Creative Cloud fonts updated",
        "Detected OS font session change"
      );
    }).then((fn) => {
      unlistenSystem = fn;
    });

    let unlistenOpenSettings: (() => void) | null = null;
    listenOpenSettings(() => {
      setSelectedView({ kind: "settings" });
    }).then((fn) => {
      unlistenOpenSettings = fn;
    });

    return () => {
      mounted = false;
      if (unlistenDelta) unlistenDelta();
      if (unlistenSystem) unlistenSystem();
      if (unlistenOpenSettings) unlistenOpenSettings();
    };
  }, [pushNotice, refreshSystemFonts]);

  // Lazy load provider catalogs when switching to their view for the first time.
  useEffect(() => {
    if (selectedView.kind === "provider") {
      if (
        selectedView.provider === "google" &&
        !googleLoadedOnce &&
        !googleLoading
      ) {
        loadGoogleCatalog(false);
      } else if (
        selectedView.provider === "system" &&
        !systemLoadedOnce &&
        !systemLoading
      ) {
        refreshSystemFonts(false);
      }
    } else if (selectedView.kind === "settings") {
      void getAiBridgeStatus()
        .then((status) => {
          if (status) setAiBridgeStatus(status);
        })
        .catch(() => {});
    } else if (
      (selectedView.kind === "playground" ||
        selectedView.kind === "smart" ||
        selectedView.kind === "collection") &&
      selectedView.kind === "playground"
    ) {
      if (!googleLoadedOnce && !googleLoading) {
        loadGoogleCatalog(false);
      }
      if (!systemLoadedOnce && !systemLoading) {
        refreshSystemFonts(true);
      }
    }
  }, [
    selectedView,
    googleLoadedOnce,
    googleLoading,
    loadGoogleCatalog,
    systemLoadedOnce,
    systemLoading,
    refreshSystemFonts,
  ]);

  const folderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of folders) {
      map.set(f.id.toLowerCase(), f.name);
    }
    return map;
  }, [folders]);

  const smartCounts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let variable = 0;
    for (const f of fonts) {
      if (f.active) active++;
      else inactive++;
      if (f.isVariable) variable++;
    }
    return {
      all: fonts.length,
      active,
      inactive,
      variable,
      favorites: favorites.length,
    };
  }, [fonts, favorites.length]);

  const allLocalFamilies = useMemo(() => {
    const grouped = new Map<string, FontFaceRecord[]>();
    for (const face of fonts) {
      const key = face.family.toLowerCase();
      const arr = grouped.get(key);
      if (arr) arr.push(face);
      else grouped.set(key, [face]);
    }
    const out = new Map<string, FontFamilyGroup>();
    for (const [key, list] of grouped.entries()) {
      list.sort(
        (a, b) =>
          a.weight - b.weight ||
          Number(a.isItalic) - Number(b.isItalic) ||
          a.faceIndex - b.faceIndex
      );
      const previewFace = choosePreviewFace(list);
      const formatSet = new Set<FontFormat>();
      const folderNamesSet = new Set<string>();
      let activeCount = 0;
      let activatableCount = 0;
      let latestModifiedMs = 0;
      let isVariable = false;
      for (const f of list) {
        formatSet.add(f.format);
        if (f.active) activeCount++;
        if (f.activatable) activatableCount++;
        if (f.modifiedMs > latestModifiedMs) latestModifiedMs = f.modifiedMs;
        if (f.isVariable) isVariable = true;
        const fname = folderNameById.get(f.folderId.toLowerCase());
        if (fname) folderNamesSet.add(fname);
      }
      out.set(key, {
        key,
        family: previewFace.family,
        variants: list,
        previewFace,
        formats: Array.from(formatSet),
        isVariable,
        activeCount,
        activatableCount,
        totalCount: list.length,
        latestModifiedMs,
        folderNames: Array.from(folderNamesSet),
      });
    }
    return out;
  }, [fonts, folderNameById]);

  const familyGroups = useMemo(() => {
    if (
      selectedView.kind !== "folder" &&
      !(
        selectedView.kind === "smart" &&
        selectedView.view !== "favorites"
      )
    ) {
      return [];
    }

    const query = searchQuery.trim().toLowerCase();

    const filteredFaces = fonts.filter((font) => {
      if (selectedView.kind === "folder") {
        if (
          font.folderId.toLowerCase() !== selectedView.folderId.toLowerCase()
        ) {
          return false;
        }
      } else {
        if (selectedView.view === "active" && !font.active) return false;
        if (selectedView.view === "inactive" && font.active) return false;
        if (selectedView.view === "variable" && !font.isVariable) return false;
      }

      if (formatFilter !== "all" && font.format !== formatFilter) {
        return false;
      }

      if (query) {
        const hay =
          `${font.family} ${font.subfamily} ${font.fullName} ${font.fileName}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const grouped = new Map<string, FontFaceRecord[]>();
    for (const face of filteredFaces) {
      const key = face.family.toLowerCase();
      const arr = grouped.get(key);
      if (arr) arr.push(face);
      else grouped.set(key, [face]);
    }

    const groups: FontFamilyGroup[] = [];
    for (const [key, list] of grouped.entries()) {
      list.sort(
        (a, b) =>
          a.weight - b.weight ||
          Number(a.isItalic) - Number(b.isItalic) ||
          a.faceIndex - b.faceIndex
      );
      const previewFace = choosePreviewFace(list);
      const formatSet = new Set<FontFormat>();
      const folderNamesSet = new Set<string>();
      let activeCount = 0;
      let activatableCount = 0;
      let latestModifiedMs = 0;
      let isVariable = false;

      for (const f of list) {
        formatSet.add(f.format);
        if (f.active) activeCount++;
        if (f.activatable) activatableCount++;
        if (f.modifiedMs > latestModifiedMs) latestModifiedMs = f.modifiedMs;
        if (f.isVariable) isVariable = true;
        const fname = folderNameById.get(f.folderId.toLowerCase());
        if (fname) folderNamesSet.add(fname);
      }

      groups.push({
        key,
        family: previewFace.family,
        variants: list,
        previewFace,
        formats: Array.from(formatSet),
        isVariable,
        activeCount,
        activatableCount,
        totalCount: list.length,
        latestModifiedMs,
        folderNames: Array.from(folderNamesSet),
      });
    }

    groups.sort((a, b) => {
      switch (sortBy) {
        case "name-desc":
          return b.family.localeCompare(a.family);
        case "recent":
          return (
            b.latestModifiedMs - a.latestModifiedMs ||
            a.family.localeCompare(b.family)
          );
        case "styles":
          return (
            b.totalCount - a.totalCount || a.family.localeCompare(b.family)
          );
        case "active-first":
          return (
            Number(b.activeCount > 0) - Number(a.activeCount > 0) ||
            b.activeCount - a.activeCount ||
            a.family.localeCompare(b.family)
          );
        case "name-asc":
        default:
          return a.family.localeCompare(b.family);
      }
    });

    return groups;
  }, [fonts, selectedView, formatFilter, searchQuery, sortBy, folderNameById]);

  const googleActiveCount = useMemo(
    () => googleFamilies.filter((f) => f.activeVariants.length > 0).length,
    [googleFamilies]
  );

  // Watched Folder handlers
  const handleAddFolder = useCallback(async () => {
    try {
      const chosen = await pickFolder();
      if (!chosen) return;
      setBusyAction(true);
      const snapshot = await addWatchedFolder(chosen);
      setFolders(snapshot.folders);
      setFonts(snapshot.fonts);
      setSelectedView({ kind: "folder", folderId: chosen });
      pushNotice("info", "Folder added to live watch", chosen);
    } catch (err) {
      pushNotice("error", "Could not add watched folder", String(err));
    } finally {
      setBusyAction(false);
    }
  }, [pushNotice]);

  const handleRemoveFolder = useCallback(
    async (folderId: string) => {
      try {
        setBusyAction(true);
        const snapshot = await removeWatchedFolder(folderId);
        setFolders(snapshot.folders);
        setFonts(snapshot.fonts);
        setSelectedView((prev) =>
          prev.kind === "folder" &&
          prev.folderId.toLowerCase() === folderId.toLowerCase()
            ? { kind: "smart", view: "all" }
            : prev
        );
        pushNotice(
          "info",
          "Removed watched folder",
          "Files on disk were kept intact."
        );
      } catch (err) {
        pushNotice("error", "Failed to remove folder", String(err));
      } finally {
        setBusyAction(false);
      }
    },
    [pushNotice]
  );

  const handleRescanFolder = useCallback(
    async (folderId: string) => {
      try {
        setBusyAction(true);
        const snapshot = await rescanFolder(folderId);
        setFolders(snapshot.folders);
        setFonts(snapshot.fonts);
        pushNotice("info", "Folder rescanned");
      } catch (err) {
        pushNotice("error", "Rescan failed", String(err));
      } finally {
        setBusyAction(false);
      }
    },
    [pushNotice]
  );

  const toggleFontsActive = useCallback(
    async (fontIds: string[], active: boolean) => {
      if (fontIds.length === 0) return;
      setPendingFontIds((prev) => {
        const next = new Set(prev);
        for (const id of fontIds) next.add(id);
        return next;
      });
      try {
        const res = await setFontsActive(fontIds, active);
        const changedSet = new Set(res.changedIds);
        if (changedSet.size > 0) {
          setFonts((prev) =>
            prev.map((f) =>
              changedSet.has(f.id) ? { ...f, active: res.active } : f
            )
          );
        }
        setFolders(res.folders);
        void getAiBridgeStatus()
          .then((status) => {
            if (status) setAiBridgeStatus(status);
          })
          .catch(() => {});
        if (res.failed.length > 0) {
          pushNotice("error", "Some fonts could not be toggled", res.failed[0]);
        }
      } catch (err) {
        pushNotice("error", "Font activation error", String(err));
      } finally {
        setPendingFontIds((prev) => {
          const next = new Set(prev);
          for (const id of fontIds) next.delete(id);
          return next;
        });
      }
    },
    [pushNotice]
  );

  const handleToggleFolderActive = useCallback(
    async (folderId: string) => {
      const folderFonts = fonts.filter(
        (f) =>
          f.folderId.toLowerCase() === folderId.toLowerCase() && f.activatable
      );
      if (folderFonts.length === 0) return;
      const allActive = folderFonts.every((f) => f.active);
      await toggleFontsActive(
        folderFonts.map((f) => f.id),
        !allActive
      );
    },
    [fonts, toggleFontsActive]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next: AppSettings = { ...settings, ...patch };
      setAppSettings(next);
      try {
        await setSettings(next);
        const status = await getAiBridgeStatus();
        if (status) setAiBridgeStatus(status);
      } catch (err) {
        pushNotice("error", "Failed to save settings", String(err));
      }
    },
    [settings, pushNotice]
  );

  const handleSyncAiBridge = useCallback(async () => {
    try {
      const status = await syncAiBridgeNow();
      if (status) {
        setAiBridgeStatus(status);
        pushNotice(
          "info",
          "Desktop & AI Agents Bridge synced",
          `${status.activeFamilyCount} ${
            status.activeFamilyCount === 1 ? "family" : "families"
          } available`
        );
      }
    } catch (err) {
      pushNotice("error", "Failed syncing AI bridge", String(err));
    }
  }, [pushNotice]);

  const handleOpenAiBridgeFolder = useCallback(async () => {
    try {
      await openAiBridgeFolder();
    } catch (err) {
      pushNotice("error", "Could not open bridge folder", String(err));
    }
  }, [pushNotice]);

  const handleHideToTray = useCallback(async () => {
    try {
      await hideToTray();
    } catch (err) {
      pushNotice("error", "Failed minimizing to tray", String(err));
    }
  }, [pushNotice]);

  const handleQuitApp = useCallback(async () => {
    try {
      await quitApp();
    } catch (err) {
      pushNotice("error", "Failed exiting app", String(err));
    }
  }, [pushNotice]);

  const handleRevealInExplorer = useCallback(
    async (filePath: string) => {
      try {
        await revealInExplorer(filePath);
      } catch (err) {
        pushNotice("error", "Could not open Explorer", String(err));
      }
    },
    [pushNotice]
  );

  // Phase 1: Google Fonts actions
  const toggleGoogleVariants = useCallback(
    async (
      family: GoogleFontFamily,
      variants: GoogleVariantRequest[],
      active: boolean
    ) => {
      if (variants.length === 0) return;
      setGooglePendingIds((prev) => {
        const next = new Set(prev);
        next.add(family.id);
        return next;
      });
      try {
        const res = await googleSetVariantsActive(
          family.id,
          family.defSubset || "latin",
          variants,
          active
        );
        setGoogleFamilies((prev) =>
          prev.map((f) =>
            f.id === res.familyId
              ? {
                  ...f,
                  activeVariants: res.activeVariants,
                  cachedVariants: res.cachedVariants,
                }
              : f
          )
        );
        setGoogleCacheBytes(res.cacheSizeBytes);
        void getAiBridgeStatus()
          .then((status) => {
            if (status) setAiBridgeStatus(status);
          })
          .catch(() => {});
        if (res.failed.length > 0) {
          pushNotice(
            "error",
            `Some variants of ${family.family} failed`,
            res.failed[0]
          );
        } else {
          pushNotice(
            "info",
            active
              ? `${family.family} activated in Windows`
              : `${family.family} deactivated`,
            `${variants.length} ${variants.length === 1 ? "style" : "styles"}`
          );
        }
      } catch (err) {
        pushNotice("error", "Google Font activation failed", String(err));
      } finally {
        setGooglePendingIds((prev) => {
          const next = new Set(prev);
          next.delete(family.id);
          return next;
        });
      }
    },
    [pushNotice]
  );

  const clearGoogleCache = useCallback(async () => {
    try {
      const res = await googleClearCache();
      setGoogleCacheBytes(res.remainingBytes);
      await loadGoogleCatalog(false);
      pushNotice(
        "info",
        "Cleared inactive Google Fonts cache",
        `${res.removedFiles} cached files removed`
      );
    } catch (err) {
      pushNotice("error", "Failed clearing cache", String(err));
    }
  }, [loadGoogleCatalog, pushNotice]);

  // Phase 3: Adobe Web Projects actions
  const connectAdobe = useCallback(
    async (token: string) => {
      setAdobeLoading(true);
      try {
        const kits = await adobeConnect(token);
        const status = await adobeGetStatus();
        setAdobeStatus(status);
        setAdobeKits(kits);
        pushNotice(
          "info",
          "Connected to Adobe Fonts",
          `${kits.length} web ${kits.length === 1 ? "project" : "projects"} loaded`
        );
      } catch (err) {
        pushNotice("error", "Adobe Fonts login failed", String(err));
        throw err;
      } finally {
        setAdobeLoading(false);
      }
    },
    [pushNotice]
  );

  const disconnectAdobe = useCallback(async () => {
    try {
      await adobeDisconnect();
      setAdobeStatus({ connected: false, maskedToken: null });
      setAdobeKits([]);
      pushNotice("info", "Disconnected Adobe Fonts token");
    } catch (err) {
      pushNotice("error", "Failed disconnecting Adobe token", String(err));
    }
  }, [pushNotice]);

  const addAdobeFamily = useCallback(
    async (kitId: string, familySlug: string, variations?: string[]) => {
      const updated = await adobeAddFamilyToKit(kitId, familySlug, variations);
      setAdobeKits((prev) => prev.map((k) => (k.id === kitId ? updated : k)));
      pushNotice("info", "Family added to Adobe Kit", "Click Publish Kit to push live.");
      return updated;
    },
    [pushNotice]
  );

  const removeAdobeFamily = useCallback(
    async (kitId: string, familyId: string) => {
      const updated = await adobeRemoveFamilyFromKit(kitId, familyId);
      setAdobeKits((prev) => prev.map((k) => (k.id === kitId ? updated : k)));
      pushNotice("info", "Family removed from Adobe Kit");
      return updated;
    },
    [pushNotice]
  );

  const publishAdobeKit = useCallback(
    async (kitId: string) => {
      const updated = await adobePublishKit(kitId);
      setAdobeKits((prev) => prev.map((k) => (k.id === kitId ? updated : k)));
      pushNotice("info", "Adobe Web Project published", `${updated.name} is live`);
      return updated;
    },
    [pushNotice]
  );

  // Phase 4: Favorites & Collections actions
  const handleToggleFavorite = useCallback(
    async (item: FontRef) => {
      try {
        const next = await toggleFavorite(item);
        setFavorites(next);
      } catch (err) {
        pushNotice("error", "Failed updating favorites", String(err));
      }
    },
    [pushNotice]
  );

  const handleCreateCollection = useCallback(
    async (name: string, color: string) => {
      try {
        const next = await createCollection(name, color);
        setCollections(next);
        pushNotice("info", "Collection created", name);
        return next;
      } catch (err) {
        pushNotice("error", "Failed creating collection", String(err));
        return null;
      }
    },
    [pushNotice]
  );

  const handleRenameCollection = useCallback(
    async (id: string, name: string, color: string) => {
      try {
        const next = await renameCollection(id, name, color);
        setCollections(next);
      } catch (err) {
        pushNotice("error", "Failed renaming collection", String(err));
      }
    },
    [pushNotice]
  );

  const handleDeleteCollection = useCallback(
    async (id: string) => {
      try {
        const next = await deleteCollection(id);
        setCollections(next);
        setSelectedView((prev) =>
          prev.kind === "collection" && prev.collectionId === id
            ? { kind: "smart", view: "all" }
            : prev
        );
        pushNotice("info", "Collection deleted");
      } catch (err) {
        pushNotice("error", "Failed deleting collection", String(err));
      }
    },
    [pushNotice]
  );

  const handleUpdateCollectionItem = useCallback(
    async (collectionId: string, item: FontRef, add: boolean) => {
      try {
        const next = await updateCollectionItem(collectionId, item, add);
        setCollections(next);
      } catch (err) {
        pushNotice("error", "Failed updating collection", String(err));
      }
    },
    [pushNotice]
  );

  const isFavorite = useCallback(
    (source: FontSource, key: string) =>
      favorites.some((f) => fontRefKeyMatch(f, source, key)),
    [favorites]
  );

  const openInPlayground = useCallback(
    (fontChoice: PlaygroundFontChoice, targetBlock?: "h1" | "h2" | "body") => {
      const blockId = targetBlock ?? activePlaygroundBlockId;
      setPlaygroundBlocks((prev) =>
        prev.map((b) => (b.id === blockId ? { ...b, font: fontChoice } : b))
      );
      setActivePlaygroundBlockId(blockId);
      setSelectedView({ kind: "playground" });
      pushNotice(
        "info",
        `Loaded ${fontChoice.family} into Playground`,
        `Applied to ${blockId.toUpperCase()} block`
      );
    },
    [activePlaygroundBlockId, pushNotice]
  );

  const checkForUpdates = useCallback(
    async (silent = false) => {
      setUpdateState((prev) => ({
        ...prev,
        status: "checking",
        errorMessage: undefined,
      }));
      try {
        const update = await checkAppUpdate();
        const checkedAt = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        if (update) {
          pendingUpdateRef.current = update;
          setUpdateState((prev) => ({
            ...prev,
            status: "available",
            availableVersion: update.version,
            releaseNotes: update.body ?? undefined,
            lastCheckedAt: checkedAt,
          }));
          pushNotice(
            "info",
            `Update v${update.version} available`,
            "Open Settings → General & Updates to install."
          );
        } else {
          pendingUpdateRef.current = null;
          setUpdateState((prev) => ({
            ...prev,
            status: "up-to-date",
            availableVersion: undefined,
            releaseNotes: undefined,
            lastCheckedAt: checkedAt,
          }));
          if (!silent) {
            pushNotice("info", "FontRust is up to date");
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setUpdateState((prev) => ({
          ...prev,
          status: silent ? "idle" : "error",
          errorMessage: silent ? undefined : message,
        }));
        if (!silent) {
          pushNotice("error", "Update check failed", message);
        }
      }
    },
    [pushNotice]
  );

  const installAvailableUpdate = useCallback(async () => {
    const update = pendingUpdateRef.current;
    if (!update) return;
    setUpdateState((prev) => ({
      ...prev,
      status: "downloading",
      downloadedBytes: 0,
      totalBytes: undefined,
      errorMessage: undefined,
    }));
    try {
      await downloadAndInstallAppUpdate(update, (downloaded, total) => {
        setUpdateState((prev) => ({
          ...prev,
          status: "downloading",
          downloadedBytes: downloaded,
          totalBytes: total,
        }));
      });
      setUpdateState((prev) => ({ ...prev, status: "installed" }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setUpdateState((prev) => ({
        ...prev,
        status: "error",
        errorMessage: message,
      }));
      pushNotice("error", "Update installation failed", message);
    }
  }, [pushNotice]);

  useEffect(() => {
    let active = true;
    void readAppVersion().then((ver) => {
      if (!active) return;
      setUpdateState((prev) => ({ ...prev, currentVersion: ver }));
    });
    const timer = window.setTimeout(() => {
      if (active) {
        void checkForUpdates(true);
      }
    }, 4500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [checkForUpdates]);

  return {
    folders,
    fonts,
    allLocalFamilies,
    familyGroups,
    smartCounts,
    favorites,
    collections,
    settings,
    loading,
    busyAction,
    pendingFontIds,
    selectedView,
    setSelectedView,
    layoutMode,
    setLayoutMode,
    sidebarCollapsed,
    setSidebarCollapsed,
    searchQuery,
    setSearchQuery,
    formatFilter,
    setFormatFilter,
    sortBy,
    setSortBy,
    theme,
    setTheme,
    preview,
    setPreview,
    notices,
    dismissNotice,
    pushNotice,
    handleAddFolder,
    handleRemoveFolder,
    handleRescanFolder,
    toggleFontsActive,
    handleToggleFolderActive,
    updateSettings,
    handleHideToTray,
    handleQuitApp,
    handleRevealInExplorer,
    // Google
    googleFamilies,
    googleLoading,
    googleCacheBytes,
    googlePendingIds,
    googleActiveCount,
    loadGoogleCatalog,
    toggleGoogleVariants,
    clearGoogleCache,
    // System & Creative Cloud
    systemFamilies,
    systemTotalFaces,
    creativeCloudCount,
    systemLoading,
    refreshSystemFonts,
    // Adobe Web Kits
    adobeStatus,
    adobeKits,
    adobeLoading,
    refreshAdobeState,
    connectAdobe,
    disconnectAdobe,
    addAdobeFamily,
    removeAdobeFamily,
    publishAdobeKit,
    // Favorites & Collections
    isFavorite,
    handleToggleFavorite,
    handleCreateCollection,
    handleRenameCollection,
    handleDeleteCollection,
    handleUpdateCollectionItem,
    // Playground
    playgroundBlocks,
    setPlaygroundBlocks,
    playgroundBg,
    setPlaygroundBg,
    playgroundMaxWidth,
    setPlaygroundMaxWidth,
    activePlaygroundBlockId,
    setActivePlaygroundBlockId,
    openInPlayground,
    // Updates & AI Bridge
    updateState,
    checkForUpdates,
    installAvailableUpdate,
    aiBridgeStatus,
    handleSyncAiBridge,
    handleOpenAiBridgeFolder,
  };
}
