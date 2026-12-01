import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { parseFvd } from "../lib/fontLoader";
import { openExternalUrl } from "../lib/tauri";
import type {
  AdobeKit,
  AdobeStatus,
  FontCollection,
  FontRef,
  PlaygroundFontChoice,
  PreviewSettings,
} from "../types/font";
import { FontActionsMenu } from "./FontActionsMenu";

interface AdobeKitsViewProps {
  status: AdobeStatus;
  kits: AdobeKit[];
  loading: boolean;
  preview: PreviewSettings;
  collections: FontCollection[];
  isFavorite: (source: "adobeKit", key: string) => boolean;
  onConnect: (token: string) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onAddFamily: (
    kitId: string,
    familySlug: string,
    variations?: string[]
  ) => Promise<AdobeKit>;
  onRemoveFamily: (kitId: string, familyId: string) => Promise<AdobeKit>;
  onPublishKit: (kitId: string) => Promise<AdobeKit>;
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

export function AdobeKitsView({
  status,
  kits,
  loading,
  preview,
  collections,
  isFavorite,
  onConnect,
  onDisconnect,
  onRefresh,
  onAddFamily,
  onRemoveFamily,
  onPublishKit,
  onToggleFavorite,
  onUpdateCollectionItem,
  onCreateCollection,
  onOpenInPlayground,
}: AdobeKitsViewProps) {
  const [tokenInput, setTokenInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [slugByKit, setSlugByKit] = useState<Record<string, string>>({});
  const [busyKitId, setBusyKitId] = useState<string | null>(null);

  useEffect(() => {
    const injected: HTMLLinkElement[] = [];
    for (const kit of kits) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = kit.cssUrl;
      link.dataset.fontrustKit = kit.id;
      document.head.appendChild(link);
      injected.push(link);
    }
    return () => {
      for (const el of injected) el.remove();
    };
  }, [kits]);

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  if (!status.connected) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-md space-y-5 rounded-[12px] border border-[var(--border)] bg-[var(--bg-surface)] p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent-link)]">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Connect Adobe Fonts Web Projects
              </h2>
              <p className="mt-1 text-[13px] leading-[1.45] font-normal text-[var(--text-secondary)]">
                Preview, edit, and publish your Adobe Fonts Kits via the
                official Typekit API.
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] p-3.5 text-[12px] leading-[1.45] text-[var(--text-secondary)]">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-link)]" />
              Stored in Windows Credential Manager
            </div>
            <p>
              Generate an API token in your Adobe Fonts account and paste it
              below.
            </p>
            <button
              type="button"
              onClick={() =>
                openExternalUrl("https://fonts.adobe.com/account/tokens")
              }
              className="btn-desktop inline-flex items-center gap-1 font-normal text-[var(--accent-link)] hover:underline"
            >
              Open Adobe Fonts API Tokens page
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAuthError(null);
              try {
                await onConnect(tokenInput);
                setTokenInput("");
              } catch (err) {
                setAuthError(String(err));
              }
            }}
            className="space-y-3"
          >
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[var(--text-secondary)]">
                Adobe Fonts API Token
              </label>
              <input
                type="password"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste your token..."
                className="h-9 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] px-3 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-focus)]"
              />
            </div>

            {authError && (
              <div className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 py-2 text-[12px] text-[var(--text-primary)]">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !tokenInput.trim()}
              className="btn-desktop btn-primary h-9 w-full text-[13px] font-semibold disabled:opacity-50"
            >
              {loading ? "Verifying token..." : "Connect Adobe Account"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Connected bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-surface)] px-6 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
            Adobe Fonts Connected
          </span>
          {status.maskedToken && (
            <code className="rounded bg-[var(--bg-badge)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
              {status.maskedToken}
            </code>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openExternalUrl("https://fonts.adobe.com/my_fonts")}
            className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1 px-2.5 text-[12px] font-normal"
          >
            Adobe Portal
            <ExternalLink className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1 px-2.5 text-[12px] font-normal disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Sync Kits
          </button>
          <button
            type="button"
            onClick={onDisconnect}
            className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1 px-2.5 text-[12px] font-normal"
          >
            <LogOut className="h-3 w-3" />
            Disconnect
          </button>
        </div>
      </div>

      {kits.length === 0 ? (
        <div className="p-10 text-center text-[13px] text-[var(--text-muted)]">
          No Web Projects (Kits) found in this Adobe account yet. Create a Web
          Project on{" "}
          <button
            type="button"
            onClick={() => openExternalUrl("https://fonts.adobe.com/my_fonts")}
            className="text-[var(--accent-link)] underline"
          >
            fonts.adobe.com
          </button>{" "}
          and click Sync Kits.
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {kits.map((kit) => {
            const slugValue = slugByKit[kit.id] ?? "";
            const isBusy = busyKitId === kit.id;
            const linkTag = `<link rel="stylesheet" href="${kit.cssUrl}">`;
            const importCss = `@import url("${kit.cssUrl}");`;

            return (
              <section key={kit.id} className="px-6 py-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        {kit.name}
                      </h3>
                      <code className="rounded bg-[var(--bg-badge)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                        {kit.id}
                      </code>
                      <span className="text-[12px] text-[var(--text-muted)]">
                        · {kit.families.length}{" "}
                        {kit.families.length === 1 ? "family" : "families"}
                      </span>
                    </div>
                    {kit.domains.length > 0 && (
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        Domains: {kit.domains.join(", ")}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(`link-${kit.id}`, linkTag)}
                      className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1 px-2.5 text-[12px] font-normal"
                    >
                      {copiedId === `link-${kit.id}` ? (
                        <Check className="h-3 w-3 text-[var(--accent-link)]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      Copy &lt;link&gt;
                    </button>

                    <button
                      type="button"
                      onClick={() => copyText(`import-${kit.id}`, importCss)}
                      className="btn-desktop btn-secondary inline-flex h-7 items-center gap-1 px-2.5 text-[12px] font-normal"
                    >
                      {copiedId === `import-${kit.id}` ? (
                        <Check className="h-3 w-3 text-[var(--accent-link)]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      Copy @import
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyKitId(kit.id);
                        try {
                          await onPublishKit(kit.id);
                        } finally {
                          setBusyKitId(null);
                        }
                      }}
                      className="btn-desktop btn-primary inline-flex h-7 items-center gap-1.5 px-3 text-[12px] font-semibold disabled:opacity-50"
                    >
                      <Rocket className="h-3 w-3" />
                      Publish Kit
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!slugValue.trim()) return;
                    setBusyKitId(kit.id);
                    try {
                      await onAddFamily(kit.id, slugValue.trim());
                      setSlugByKit((prev) => ({ ...prev, [kit.id]: "" }));
                    } finally {
                      setBusyKitId(null);
                    }
                  }}
                  className="mt-3 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={slugValue}
                    onChange={(e) =>
                      setSlugByKit((prev) => ({
                        ...prev,
                        [kit.id]: e.target.value,
                      }))
                    }
                    placeholder="Add Adobe font by slug (e.g. proxima-nova, futura-pt, aktiv-grotesk)..."
                    className="h-8 min-w-0 flex-1 rounded-[8px] border border-[var(--border)] bg-[var(--bg-control)] px-3 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-focus)]"
                  />
                  <button
                    type="submit"
                    disabled={isBusy || !slugValue.trim()}
                    className="btn-desktop btn-secondary inline-flex h-8 items-center gap-1 px-3 text-[12px] font-semibold disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add to Kit
                  </button>
                </form>

                <div className="mt-3 divide-y divide-[var(--border-soft)] rounded-[10px] border border-[var(--border)] bg-[var(--bg-surface)]">
                  {kit.families.map((fam) => {
                    const firstFvd = parseFvd(fam.variations[0] ?? "n4");
                    const specimen = preview.sampleText.trim() || fam.name;
                    const fontRef: FontRef = {
                      source: "adobeKit",
                      key: `${kit.id}:${fam.slug}`,
                      family: fam.name,
                      providerMeta: `${kit.id}|${fam.cssStack}`,
                    };

                    return (
                      <div key={fam.id} className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                              {fam.name}
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {fam.slug} · {fam.variations.join(", ")}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <FontActionsMenu
                              fontRef={fontRef}
                              isFavorite={isFavorite(
                                "adobeKit",
                                `${kit.id}:${fam.slug}`
                              )}
                              collections={collections}
                              playgroundChoice={{
                                source: "adobeKit",
                                family: fam.name,
                                cssFamily: fam.cssStack,
                                adobeKitId: kit.id,
                                adobeCssUrl: kit.cssUrl,
                              }}
                              onToggleFavorite={onToggleFavorite}
                              onUpdateCollectionItem={onUpdateCollectionItem}
                              onCreateCollection={onCreateCollection}
                              onOpenInPlayground={onOpenInPlayground}
                            />

                            <button
                              type="button"
                              onClick={() =>
                                copyText(
                                  `css-${kit.id}-${fam.id}`,
                                  `font-family: ${fam.cssStack};`
                                )
                              }
                              title="Copy CSS font-family"
                              className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
                            >
                              {copiedId === `css-${kit.id}-${fam.id}` ? (
                                <Check className="h-3.5 w-3.5 text-[var(--accent-link)]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyKitId(kit.id);
                                try {
                                  await onRemoveFamily(kit.id, fam.id);
                                } finally {
                                  setBusyKitId(null);
                                }
                              }}
                              title="Remove family from kit"
                              className="btn-desktop btn-ghost p-1.5 text-[var(--text-muted)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div
                          className="mt-2 break-words text-[var(--text-primary)]"
                          style={{
                            fontFamily: fam.cssStack,
                            fontWeight: firstFvd.weight,
                            fontStyle: firstFvd.italic ? "italic" : "normal",
                            fontSize: `${preview.fontSize}px`,
                            lineHeight: preview.lineHeight,
                            letterSpacing: `${preview.letterSpacing}em`,
                            textAlign: preview.align,
                          }}
                        >
                          {specimen}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
