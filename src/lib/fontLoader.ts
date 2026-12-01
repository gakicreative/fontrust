import {
  buildFontUrl,
  buildGooglePreviewUrl,
  isTauriRuntime,
} from "./tauri";
import type { FontFaceRecord, GoogleFontFamily } from "../types/font";

interface CacheEntry {
  alias: string;
  fontFace: FontFace;
}

const MAX_CACHED_FACES = 300;

class FontLoader {
  private cache = new Map<string, CacheEntry>();
  private inFlight = new Map<string, Promise<string>>();

  private getCacheKey(fontId: string, modifiedMs: number): string {
    return `${fontId}:${modifiedMs}`;
  }

  public getAlias(font: FontFaceRecord): string {
    return `fr-${font.id}-${font.modifiedMs}`;
  }

  public async loadFont(font: FontFaceRecord): Promise<string> {
    if (!isTauriRuntime()) {
      throw new Error("Font custom protocol requires Tauri desktop runtime");
    }

    const cacheKey = this.getCacheKey(font.id, font.modifiedMs);
    const alias = this.getAlias(font);
    const url = buildFontUrl(font.id, font.modifiedMs);
    return this.loadByUrl(cacheKey, alias, url);
  }

  public async loadGooglePreview(
    family: GoogleFontFamily,
    weight = family.previewWeight,
    style = family.previewStyle
  ): Promise<string> {
    const subset = family.defSubset || "latin";
    const cacheKey = `google:${family.id}:${subset}:${weight}:${style}`;
    const alias = `fr-gf-${family.id}-${weight}-${style}`;

    if (isTauriRuntime()) {
      const url = buildGooglePreviewUrl(family.id, subset, weight, style);
      return this.loadByUrl(cacheKey, alias, url);
    }

    const fallbackUrl = `https://cdn.jsdelivr.net/fontsource/fonts/${family.id}@latest/${subset}-${weight}-${style}.woff2`;
    return this.loadByUrl(cacheKey, alias, fallbackUrl);
  }

  private async loadByUrl(
    cacheKey: string,
    alias: string,
    url: string
  ): Promise<string> {
    const existing = this.cache.get(cacheKey);
    if (existing) {
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, existing);
      return existing.alias;
    }

    const pending = this.inFlight.get(cacheKey);
    if (pending) {
      return pending;
    }

    const promise = (async () => {
      const face = new FontFace(alias, `url("${url}")`);
      const loaded = await face.load();
      document.fonts.add(loaded);

      this.cache.set(cacheKey, { alias, fontFace: loaded });
      this.evictOverflow();
      return alias;
    })().finally(() => {
      this.inFlight.delete(cacheKey);
    });

    this.inFlight.set(cacheKey, promise);
    return promise;
  }

  public evictFont(fontId: string): void {
    for (const [key, entry] of this.cache.entries()) {
      if (key.startsWith(`${fontId}:`)) {
        document.fonts.delete(entry.fontFace);
        this.cache.delete(key);
      }
    }
  }

  private evictOverflow(): void {
    while (this.cache.size > MAX_CACHED_FACES) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      const entry = this.cache.get(oldestKey);
      if (entry) {
        document.fonts.delete(entry.fontFace);
      }
      this.cache.delete(oldestKey);
    }
  }
}

export const fontLoader = new FontLoader();

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function weightLabel(weight: number): string {
  if (weight <= 150) return "Thin";
  if (weight <= 250) return "ExtraLight";
  if (weight <= 350) return "Light";
  if (weight <= 450) return "Regular";
  if (weight <= 550) return "Medium";
  if (weight <= 650) return "SemiBold";
  if (weight <= 750) return "Bold";
  if (weight <= 850) return "ExtraBold";
  return "Black";
}

export function parseFvd(fvd: string): { weight: number; italic: boolean } {
  const styleChar = fvd[0] ?? "n";
  const weightDigit = Number(fvd[1] ?? "4");
  const weight = Number.isFinite(weightDigit)
    ? Math.min(900, Math.max(100, weightDigit * 100))
    : 400;
  return {
    weight,
    italic: styleChar === "i" || styleChar === "o",
  };
}
