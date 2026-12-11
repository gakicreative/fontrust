export type FontFormat = "ttf" | "otf" | "ttc" | "woff" | "woff2";

export type FontSource = "local" | "google" | "system" | "adobeKit";

export interface FontRef {
  source: FontSource;
  key: string;
  family: string;
  providerMeta?: string | null;
}

export interface FontCollection {
  id: string;
  name: string;
  color: string;
  items: FontRef[];
  createdAtMs: number;
}

export interface VariationAxis {
  tag: string;
  min: number;
  default: number;
  max: number;
}

export interface FontFaceRecord {
  id: string;
  folderId: string;
  filePath: string;
  fileName: string;
  faceIndex: number;
  family: string;
  subfamily: string;
  fullName: string;
  postscriptName: string | null;
  version: string | null;
  format: FontFormat;
  weight: number;
  width: number;
  isItalic: boolean;
  isVariable: boolean;
  axes: VariationAxis[];
  glyphCount: number;
  fileSize: number;
  modifiedMs: number;
  activatable: boolean;
  active: boolean;
}

export interface WatchedFolder {
  id: string;
  path: string;
  name: string;
  exists: boolean;
  fontCount: number;
  activeCount: number;
}

export interface AppSettings {
  deactivateOnExit: boolean;
  minimizeToTray: boolean;
  minimizeOnMinimize: boolean;
  registerUserFonts: boolean;
}

export interface AiBridgeStatus {
  bridgeDir: string;
  manifestPath: string;
  cssPath: string;
  markdownPath: string;
  activeFontCount: number;
  activeFamilyCount: number;
  userRegisteredCount: number;
  registerUserFonts: boolean;
  updatedAtMs: number;
}

export type LayoutMode = "list" | "grid";

export interface LibrarySnapshot {
  folders: WatchedFolder[];
  fonts: FontFaceRecord[];
  settings: AppSettings;
  favorites: FontRef[];
  collections: FontCollection[];
}

export interface WatchDeltaPayload {
  added: FontFaceRecord[];
  updated: FontFaceRecord[];
  removedIds: string[];
  folders: WatchedFolder[];
  timestampMs: number;
}

export interface ActivationResult {
  changedIds: string[];
  active: boolean;
  failed: string[];
  folders: WatchedFolder[];
}

export interface FontFamilyGroup {
  key: string;
  family: string;
  variants: FontFaceRecord[];
  previewFace: FontFaceRecord;
  formats: FontFormat[];
  isVariable: boolean;
  activeCount: number;
  activatableCount: number;
  totalCount: number;
  latestModifiedMs: number;
  folderNames: string[];
}

export interface GoogleFontFamily {
  id: string;
  family: string;
  category: string;
  subsets: string[];
  defSubset: string;
  weights: number[];
  styles: string[];
  variable: boolean;
  lastModified: string;
  license: string | null;
  previewWeight: number;
  previewStyle: string;
  cachedVariants: string[];
  activeVariants: string[];
}

export interface GoogleCatalogResponse {
  families: GoogleFontFamily[];
  fetchedAtMs: number;
  cacheSizeBytes: number;
  fromCache: boolean;
}

export interface GoogleVariantRequest {
  weight: number;
  style: string;
}

export interface GoogleActivationResult {
  familyId: string;
  activeVariants: string[];
  cachedVariants: string[];
  failed: string[];
  cacheSizeBytes: number;
}

export interface GoogleCacheClearResult {
  removedFiles: number;
  freedBytes: number;
  remainingBytes: number;
}

export type SystemFontOrigin = "windows" | "user" | "creative_cloud";

export interface SystemFontStyle {
  fullName: string;
  styleName: string;
  weight: number;
  isItalic: boolean;
}

export interface SystemFontFamily {
  family: string;
  styles: SystemFontStyle[];
  origin: SystemFontOrigin;
  managedByFontrust: boolean;
}

export interface SystemFontsResponse {
  families: SystemFontFamily[];
  totalFaces: number;
  creativeCloudCount: number;
}

export interface AdobeStatus {
  connected: boolean;
  maskedToken: string | null;
}

export interface AdobeKitFamily {
  id: string;
  name: string;
  slug: string;
  subset: string;
  cssNames: string[];
  cssStack: string;
  variations: string[];
}

export interface AdobeKit {
  id: string;
  name: string;
  domains: string[];
  analytics: boolean;
  families: AdobeKitFamily[];
  cssUrl: string;
}

export interface AdobeVariationInfo {
  id: string;
  name: string;
  fvd: string;
}

export interface AdobeFamilyLookup {
  id: string;
  name: string;
  slug: string;
  cssNames: string[];
  variations: AdobeVariationInfo[];
}

export type SmartView = "all" | "active" | "inactive" | "variable" | "favorites";

export type ProviderView = "google" | "system" | "adobe-kits";

export type SelectedView =
  | { kind: "smart"; view: SmartView }
  | { kind: "folder"; folderId: string }
  | { kind: "provider"; provider: ProviderView }
  | { kind: "collection"; collectionId: string }
  | { kind: "playground" }
  | { kind: "settings" };

export type SortOption =
  | "name-asc"
  | "name-desc"
  | "recent"
  | "styles"
  | "active-first";

export type TextAlignOption = "left" | "center" | "right";
export type ThemeMode = "dark" | "light";

export interface PreviewSettings {
  sampleText: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  align: TextAlignOption;
}

export interface PlaygroundFontChoice {
  source: FontSource;
  family: string;
  cssFamily: string;
  googleId?: string;
  googleSubset?: string;
  adobeKitId?: string;
  adobeCssUrl?: string;
}

export interface PlaygroundBlock {
  id: "h1" | "h2" | "body";
  label: string;
  text: string;
  font: PlaygroundFontChoice | null;
  weight: number;
  italic: boolean;
  size: number;
  lineHeight: number;
  letterSpacing: number;
  color: string;
  align: TextAlignOption;
}

export interface ActivityNotice {
  id: string;
  kind: "delta" | "error" | "info";
  title: string;
  detail?: string;
  timestamp: number;
}
