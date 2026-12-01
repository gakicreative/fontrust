import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { isTauriRuntime } from "./tauri";

export type UpdateStatusKind =
  | "idle"
  | "checking"
  | "up-to-date"
  | "available"
  | "downloading"
  | "installed"
  | "error";

export interface AppUpdateState {
  currentVersion: string;
  status: UpdateStatusKind;
  availableVersion?: string;
  releaseNotes?: string;
  downloadedBytes: number;
  totalBytes?: number;
  errorMessage?: string;
  lastCheckedAt?: string;
}

export type PendingUpdateHandle = Update;

export async function readAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return "0.1.0";
  try {
    return await getVersion();
  } catch {
    return "0.1.0";
  }
}

export async function checkAppUpdate(): Promise<Update | null> {
  if (!isTauriRuntime()) return null;
  return await check();
}

export async function downloadAndInstallAppUpdate(
  update: Update,
  onProgress: (downloaded: number, total?: number) => void
): Promise<void> {
  let downloaded = 0;
  let total: number | undefined;
  await update.downloadAndInstall((event) => {
    if (event.event === "Started") {
      total = event.data.contentLength;
      downloaded = 0;
      onProgress(0, total);
    } else if (event.event === "Progress") {
      downloaded += event.data.chunkLength;
      onProgress(downloaded, total);
    } else if (event.event === "Finished") {
      onProgress(total ?? downloaded, total);
    }
  });
  await relaunch();
}
