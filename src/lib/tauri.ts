import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  ActivationResult,
  AdobeFamilyLookup,
  AdobeKit,
  AdobeStatus,
  AiBridgeStatus,
  AppSettings,
  FontCollection,
  FontRef,
  GoogleActivationResult,
  GoogleCacheClearResult,
  GoogleCatalogResponse,
  GoogleVariantRequest,
  LibrarySnapshot,
  SystemFontsResponse,
  WatchDeltaPayload,
} from "../types/font";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

function protocolOrigin(): string {
  const isWindows =
    typeof navigator !== "undefined" &&
    navigator.userAgent.toLowerCase().includes("windows");
  return isWindows ? "http://fontrust.localhost" : "fontrust://localhost";
}

export function buildFontUrl(fontId: string, modifiedMs: number): string {
  const encoded = encodeURIComponent(fontId);
  return `${protocolOrigin()}/font/${encoded}?v=${modifiedMs}`;
}

export function buildGooglePreviewUrl(
  familyId: string,
  subset: string,
  weight: number,
  style: string
): string {
  return `${protocolOrigin()}/google-preview/${encodeURIComponent(familyId)}/${encodeURIComponent(subset)}/${weight}/${encodeURIComponent(style)}`;
}

export async function getLibrary(): Promise<LibrarySnapshot> {
  if (!isTauriRuntime()) {
    return {
      folders: [],
      fonts: [],
      settings: {
        deactivateOnExit: true,
        minimizeToTray: true,
        minimizeOnMinimize: false,
        registerUserFonts: true,
      },
      favorites: [],
      collections: [],
    };
  }
  return invoke<LibrarySnapshot>("get_library");
}

export async function pickFolder(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Select a folder to watch in real time",
  });
  return typeof selected === "string" ? selected : null;
}

export async function addWatchedFolder(path: string): Promise<LibrarySnapshot> {
  return invoke<LibrarySnapshot>("add_watched_folder", { path });
}

export async function removeWatchedFolder(
  folderId: string
): Promise<LibrarySnapshot> {
  return invoke<LibrarySnapshot>("remove_watched_folder", { folderId });
}

export async function rescanFolder(folderId: string): Promise<LibrarySnapshot> {
  return invoke<LibrarySnapshot>("rescan_folder", { folderId });
}

export async function setFontsActive(
  fontIds: string[],
  active: boolean
): Promise<ActivationResult> {
  return invoke<ActivationResult>("set_fonts_active", { fontIds, active });
}

export async function setSettings(settings: AppSettings): Promise<AppSettings> {
  return invoke<AppSettings>("set_settings", { settings });
}

export async function revealInExplorer(filePath: string): Promise<void> {
  return invoke<void>("reveal_in_explorer", { filePath });
}

export async function hideToTray(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("hide_to_tray");
}

export async function quitApp(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("quit_app");
}

export async function listenOpenSettings(
  handler: () => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen("ui:open-settings", () => {
    handler();
  });
}

export async function listenLibraryDelta(
  handler: (payload: WatchDeltaPayload) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<WatchDeltaPayload>("library:delta", (event) => {
    handler(event.payload);
  });
}

export async function listenSystemFontsChanged(
  handler: () => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen("system-fonts:changed", () => {
    handler();
  });
}

// Phase 1: Google Fonts
export async function googleGetCatalog(
  forceRefresh = false
): Promise<GoogleCatalogResponse> {
  return invoke<GoogleCatalogResponse>("google_get_catalog", { forceRefresh });
}

export async function googleSetVariantsActive(
  familyId: string,
  subset: string,
  variants: GoogleVariantRequest[],
  active: boolean
): Promise<GoogleActivationResult> {
  return invoke<GoogleActivationResult>("google_set_variants_active", {
    familyId,
    subset,
    variants,
    active,
  });
}

export async function googleClearCache(): Promise<GoogleCacheClearResult> {
  return invoke<GoogleCacheClearResult>("google_clear_cache");
}

// Phase 2: System & Creative Cloud
export async function systemGetFonts(): Promise<SystemFontsResponse> {
  return invoke<SystemFontsResponse>("system_get_fonts");
}

export async function openExternalUrl(url: string): Promise<void> {
  return invoke<void>("open_external_url", { url });
}

// Phase 3: Adobe Web Projects (Typekit API)
export async function adobeGetStatus(): Promise<AdobeStatus> {
  return invoke<AdobeStatus>("adobe_get_status");
}

export async function adobeConnect(token: string): Promise<AdobeKit[]> {
  return invoke<AdobeKit[]>("adobe_connect", { token });
}

export async function adobeDisconnect(): Promise<void> {
  return invoke<void>("adobe_disconnect");
}

export async function adobeListKits(): Promise<AdobeKit[]> {
  return invoke<AdobeKit[]>("adobe_list_kits");
}

export async function adobeLookupFamily(
  slug: string
): Promise<AdobeFamilyLookup> {
  return invoke<AdobeFamilyLookup>("adobe_lookup_family", { slug });
}

export async function adobeAddFamilyToKit(
  kitId: string,
  familySlugOrId: string,
  variations?: string[]
): Promise<AdobeKit> {
  return invoke<AdobeKit>("adobe_add_family_to_kit", {
    kitId,
    familySlugOrId,
    variations: variations ?? null,
  });
}

export async function adobeRemoveFamilyFromKit(
  kitId: string,
  familyId: string
): Promise<AdobeKit> {
  return invoke<AdobeKit>("adobe_remove_family_from_kit", {
    kitId,
    familyId,
  });
}

export async function adobePublishKit(kitId: string): Promise<AdobeKit> {
  return invoke<AdobeKit>("adobe_publish_kit", { kitId });
}

// Phase 4: Favorites & Collections
export async function toggleFavorite(item: FontRef): Promise<FontRef[]> {
  return invoke<FontRef[]>("toggle_favorite", { item });
}

export async function createCollection(
  name: string,
  color: string
): Promise<FontCollection[]> {
  return invoke<FontCollection[]>("create_collection", { name, color });
}

export async function renameCollection(
  id: string,
  name: string,
  color: string
): Promise<FontCollection[]> {
  return invoke<FontCollection[]>("rename_collection", { id, name, color });
}

export async function deleteCollection(id: string): Promise<FontCollection[]> {
  return invoke<FontCollection[]>("delete_collection", { id });
}

export async function updateCollectionItem(
  collectionId: string,
  item: FontRef,
  add: boolean
): Promise<FontCollection[]> {
  return invoke<FontCollection[]>("update_collection_item", {
    collectionId,
    item,
    add,
  });
}

// AI Agents Bridge & Windows DirectWrite Resync
export async function getAiBridgeStatus(): Promise<AiBridgeStatus | null> {
  if (!isTauriRuntime()) return null;
  return invoke<AiBridgeStatus>("get_ai_bridge_status");
}

export async function syncAiBridgeNow(): Promise<AiBridgeStatus | null> {
  if (!isTauriRuntime()) return null;
  return invoke<AiBridgeStatus>("sync_ai_bridge_now");
}

export async function openAiBridgeFolder(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("open_ai_bridge_folder");
}
