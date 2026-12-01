import { useEffect, useMemo, useState } from "react";
import { Play, Star, Trash2 } from "lucide-react";
import { fontLoader } from "../lib/fontLoader";
import type {
  AdobeKit,
  FontFamilyGroup,
  FontRef,
  GoogleFontFamily,
  PlaygroundFontChoice,
  PreviewSettings,
  SystemFontFamily,
} from "../types/font";

interface CollectionOrFavoritesViewProps {
  title: string;
  subtitle: string;
  accentColor?: string;
  items: FontRef[];
  localFamilies: Map<string, FontFamilyGroup>;
  googleFamilies: GoogleFontFamily[];
  systemFamilies: SystemFontFamily[];
  adobeKits: AdobeKit[];
  preview: PreviewSettings;
  onRemoveItem: (item: FontRef) => void;
  onToggleLocalActive: (fontIds: string[], active: boolean) => void;
  onToggleGoogleActive: (family: GoogleFontFamily, active: boolean) => void;
  onOpenInPlayground: (choice: PlaygroundFontChoice) => void;
}

const SOURCE_LABELS: Record<FontRef["source"], string> = {
  local: "Local",
  google: "Google Fonts",
  system: "System / CC",
  adobeKit: "Adobe Kit",
};

export function CollectionOrFavoritesView({
  title,
  subtitle,
  accentColor,
  items,
  localFamilies,
  googleFamilies,
  adobeKits,
  preview,
  onRemoveItem,
  onToggleLocalActive,
  onToggleGoogleActive,
  onOpenInPlayground,
}: CollectionOrFavoritesViewProps) {
  const [loadedCssMap, setLoadedCssMap] = useState<Record<string, string>>({});

  const googleById = useMemo(() => {
    const m = new Map<string, GoogleFontFamily>();
    for (const f of googleFamilies) m.set(f.id, f);
    return m;
  }, [googleFamilies]);

  const kitById = useMemo(() => {
    const m = new Map<string, AdobeKit>();
    for (const k of adobeKits) m.set(k.id, k);
    return m;
  }, [adobeKits]);

  useEffect(() => {
    const urls = new Set<string>();
    for (const item of items) {
      if (item.source === "adobeKit") {
        const kitId = item.key.split(":")[0];
        const kit = kitById.get(kitId);
        if (kit) urls.add(kit.cssUrl);
      }
    }
    const links: HTMLLinkElement[] = [];
    for (const href of urls) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
      links.push(link);
    }
    return () => {
      for (const el of links) el.remove();
    };
  }, [items, kitById]);

  useEffect(() => {
    let cancelled = false;
    for (const item of items) {
      const uid = `${item.source}:${item.key}`;
      if (item.source === "local") {
        const grp = localFamilies.get(item.key.toLowerCase());
        if (grp) {
          fontLoader
            .loadFont(grp.previewFace)
            .then((alias) => {
              if (!cancelled) {
                setLoadedCssMap((prev) => ({
                  ...prev,
                  [uid]: `"${alias}", sans-serif`,
                }));
              }
            })
            .catch(() => {});
        }
      } else if (item.source === "google") {
        const gf = googleById.get(item.key);
        const subset = item.providerMeta?.split("|")[1] || "latin";
        const pseudoFamily: GoogleFontFamily = gf ?? {
          id: item.key,
          family: item.family,
          category: "sans-serif",
          subsets: [subset],
          defSubset: subset,
          weights: [400],
          styles: ["normal"],
          variable: false,
          lastModified: "",
          license: null,
          previewWeight: 400,
          previewStyle: "normal",
          cachedVariants: [],
          activeVariants: [],
        };
        fontLoader
          .loadGooglePreview(pseudoFamily)
          .then((alias) => {
            if (!cancelled) {
              setLoadedCssMap((prev) => ({
                ...prev,
                [uid]: `"${alias}", sans-serif`,
              }));
            }
          })
          .catch(() => {});
      }
    }
    return () => {
      cancelled = true;
    };
  }, [items, localFamilies, googleById]);

  return (
    <div>
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-surface)] px-6 py-2.5">
        <div className="flex items-center gap-2.5">
          {accentColor ? (
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
          ) : (
            <Star className="h-3.5 w-3.5 fill-[var(--accent-link)] text-[var(--accent-link)]" />
          )}
          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
            {title}
          </span>
          <span className="text-[12px] text-[var(--text-muted)]">
            — {subtitle}
          </span>
        </div>
        <span className="text-[12px] font-normal text-[var(--text-muted)] tabular-nums">
          {items.length} {items.length === 1 ? "font" : "fonts"}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="p-12 text-center text-[13px] text-[var(--text-muted)]">
          No fonts saved here yet. Click the star or bookmark icon on any Local,
          Google, System, or Adobe Kit font row to collect it here.
        </div>
      ) : (
        <div>
          {items.map((item) => {
            const uid = `${item.source}:${item.key}`;
            const localGrp =
              item.source === "local"
                ? localFamilies.get(item.key.toLowerCase())
                : undefined;
            const googleFam =
              item.source === "google" ? googleById.get(item.key) : undefined;
            const kitId =
              item.source === "adobeKit" ? item.key.split(":")[0] : undefined;
            const kit = kitId ? kitById.get(kitId) : undefined;

            const cssFamily =
              item.source === "system"
                ? `"${item.family}", sans-serif`
                : item.source === "adobeKit"
                ? item.providerMeta?.split("|")[1] ||
                  `"${item.family}", sans-serif`
                : loadedCssMap[uid] || `"${item.family}", sans-serif`;

            const isActive = localGrp
              ? localGrp.activeCount > 0
              : googleFam
              ? googleFam.activeVariants.length > 0
              : false;

            const canToggle = Boolean(
              (localGrp && localGrp.activatableCount > 0) || googleFam
            );

            const playgroundChoice: PlaygroundFontChoice = {
              source: item.source,
              family: item.family,
              cssFamily,
              googleId: item.source === "google" ? item.key : undefined,
              googleSubset:
                item.source === "google"
                  ? googleFam?.defSubset || "latin"
                  : undefined,
              adobeKitId: kitId,
              adobeCssUrl: kit?.cssUrl,
            };

            const specimen = preview.sampleText.trim() || item.family;

            return (
              <article
                key={uid}
                className="group border-b border-[var(--border-soft)] px-6 pt-3.5 pb-4 transition hover:bg-[var(--bg-hover)]"
              >
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {canToggle && (
                      <button
                        type="button"
                        onClick={() => {
                          if (localGrp) {
                            const ids = localGrp.variants
                              .filter((v) => v.activatable)
                              .map((v) => v.id);
                            onToggleLocalActive(ids, !isActive);
                          } else if (googleFam) {
                            onToggleGoogleActive(googleFam, !isActive);
                          }
                        }}
                        title={
                          isActive
                            ? "Deactivate in Windows"
                            : "Activate in Windows"
                        }
                        className={`btn-desktop h-3.5 w-3.5 shrink-0 rounded-full border ${
                          isActive
                            ? "border-[var(--accent)] bg-[var(--accent)]"
                            : "border-[var(--border-strong)] hover:border-[var(--accent-link)]"
                        }`}
                      />
                    )}

                    <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                      {item.family}
                    </h3>

                    <span className="text-[11px] font-normal text-[var(--text-muted)]">
                      {SOURCE_LABELS[item.source]}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 opacity-70 transition group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => onOpenInPlayground(playgroundChoice)}
                      title="Open in Playground"
                      className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-link)]"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item)}
                      title="Remove"
                      className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div
                  className="break-words pl-6 text-[var(--text-primary)]"
                  style={{
                    fontFamily: cssFamily,
                    fontSize: `${preview.fontSize}px`,
                    lineHeight: preview.lineHeight,
                    letterSpacing: `${preview.letterSpacing}em`,
                    textAlign: preview.align,
                  }}
                >
                  {specimen}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
