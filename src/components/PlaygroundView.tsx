import { useEffect, useMemo, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Code2,
  Copy,
  Sliders,
} from "lucide-react";
import { fontLoader } from "../lib/fontLoader";
import type {
  AdobeKit,
  FontFamilyGroup,
  GoogleFontFamily,
  PlaygroundBlock,
  PlaygroundFontChoice,
  SystemFontFamily,
} from "../types/font";

interface PlaygroundViewProps {
  blocks: PlaygroundBlock[];
  background: string;
  maxWidth: number;
  activeBlockId: "h1" | "h2" | "body";
  localFamilies: Map<string, FontFamilyGroup>;
  googleFamilies: GoogleFontFamily[];
  systemFamilies: SystemFontFamily[];
  adobeKits: AdobeKit[];
  onChangeBlocks: (
    updater: (prev: PlaygroundBlock[]) => PlaygroundBlock[]
  ) => void;
  onChangeBackground: (bg: string) => void;
  onChangeMaxWidth: (w: number) => void;
  onSelectBlock: (id: "h1" | "h2" | "body") => void;
}

const BG_PRESETS = [
  { label: "Pure White", bg: "#ffffff", fg: "#1d1d1f", subFg: "#333333" },
  { label: "Parchment", bg: "#f5f5f7", fg: "#1d1d1f", subFg: "#333333" },
  { label: "Near-Black Tile", bg: "#272729", fg: "#ffffff", subFg: "#cccccc" },
  { label: "Pure Black", bg: "#000000", fg: "#ffffff", subFg: "#cccccc" },
];

export function PlaygroundView({
  blocks,
  background,
  maxWidth,
  activeBlockId,
  localFamilies,
  googleFamilies,
  systemFamilies,
  adobeKits,
  onChangeBlocks,
  onChangeBackground,
  onChangeMaxWidth,
  onSelectBlock,
}: PlaygroundViewProps) {
  const [rightTab, setRightTab] = useState<"style" | "export">("style");
  const [fontSearch, setFontSearch] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedBlock =
    blocks.find((b) => b.id === activeBlockId) ?? blocks[0];

  const updateSelectedBlock = (patch: Partial<PlaygroundBlock>) => {
    onChangeBlocks((prev) =>
      prev.map((b) => (b.id === selectedBlock.id ? { ...b, ...patch } : b))
    );
  };

  useEffect(() => {
    const urls = new Set<string>();
    for (const b of blocks) {
      if (b.font?.adobeCssUrl) urls.add(b.font.adobeCssUrl);
    }
    const mounted: HTMLLinkElement[] = [];
    for (const href of urls) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
      mounted.push(link);
    }
    return () => {
      for (const el of mounted) el.remove();
    };
  }, [blocks]);

  const allFontChoices = useMemo(() => {
    const list: PlaygroundFontChoice[] = [];
    for (const grp of localFamilies.values()) {
      list.push({
        source: "local",
        family: grp.family,
        cssFamily: `"${grp.family}", sans-serif`,
      });
    }
    for (const gf of googleFamilies) {
      list.push({
        source: "google",
        family: gf.family,
        cssFamily: `"${gf.family}", sans-serif`,
        googleId: gf.id,
        googleSubset: gf.defSubset || "latin",
      });
    }
    for (const sf of systemFamilies) {
      list.push({
        source: "system",
        family: sf.family,
        cssFamily: `"${sf.family}", sans-serif`,
      });
    }
    for (const kit of adobeKits) {
      for (const fam of kit.families) {
        list.push({
          source: "adobeKit",
          family: fam.name,
          cssFamily: fam.cssStack,
          adobeKitId: kit.id,
          adobeCssUrl: kit.cssUrl,
        });
      }
    }
    return list;
  }, [localFamilies, googleFamilies, systemFamilies, adobeKits]);

  const matchingChoices = useMemo(() => {
    const q = fontSearch.trim().toLowerCase();
    const filtered = q
      ? allFontChoices.filter((c) => c.family.toLowerCase().includes(q))
      : allFontChoices;
    return filtered.slice(0, 60);
  }, [allFontChoices, fontSearch]);

  const applyFontChoice = async (choice: PlaygroundFontChoice) => {
    if (choice.source === "local") {
      const grp = localFamilies.get(choice.family.toLowerCase());
      if (grp) {
        try {
          const alias = await fontLoader.loadFont(grp.previewFace);
          updateSelectedBlock({
            font: { ...choice, cssFamily: `"${alias}", sans-serif` },
          });
          return;
        } catch {
          // fallback below
        }
      }
    } else if (choice.source === "google" && choice.googleId) {
      const gf = googleFamilies.find((g) => g.id === choice.googleId);
      if (gf) {
        try {
          const alias = await fontLoader.loadGooglePreview(gf);
          updateSelectedBlock({
            font: { ...choice, cssFamily: `"${alias}", sans-serif` },
          });
          return;
        } catch {
          // fallback below
        }
      }
    }
    updateSelectedBlock({ font: choice });
  };

  const { exportCss, exportHeadLinks } = useMemo(() => {
    const headLinks: string[] = [];
    const googleNames = new Set<string>();
    const adobeUrls = new Set<string>();

    for (const b of blocks) {
      if (b.font?.source === "google") {
        googleNames.add(b.font.family.replace(/\s+/g, "+"));
      } else if (b.font?.adobeCssUrl) {
        adobeUrls.add(b.font.adobeCssUrl);
      }
    }

    if (googleNames.size > 0) {
      const query = Array.from(googleNames)
        .map((n) => `family=${n}:ital,wght@0,300..800;1,300..800`)
        .join("&");
      headLinks.push(
        `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${query}&display=swap">`
      );
    }
    for (const url of adobeUrls) {
      headLinks.push(`<link rel="stylesheet" href="${url}">`);
    }

    const cssRules = blocks.map((b) => {
      const selector = b.id === "body" ? "body, p" : b.id;
      const fontName = b.font
        ? `"${b.font.family}", sans-serif`
        : "SF Pro Display, system-ui, -apple-system, sans-serif";
      return `${selector} {\n  font-family: ${fontName};\n  font-weight: ${b.weight};\n  font-style: ${
        b.italic ? "italic" : "normal"
      };\n  font-size: ${b.size}px;\n  line-height: ${b.lineHeight};\n  letter-spacing: ${
        b.letterSpacing
      }em;\n  text-align: ${b.align};\n  color: ${b.color};\n}`;
    });

    return {
      exportHeadLinks: headLinks.join("\n"),
      exportCss: `.playground-canvas {\n  background-color: ${background};\n  max-width: ${maxWidth}px;\n  margin: 0 auto;\n  padding: 48px;\n}\n\n${cssRules.join(
        "\n\n"
      )}`,
    };
  }, [blocks, background, maxWidth]);

  const copyToClipboard = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {/* Live Typography Canvas */}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="flex h-12 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-surface)] px-6">
          <div className="flex items-center gap-1 rounded-[7px] bg-[var(--bg-control)] p-0.5">
            {blocks.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBlock(b.id)}
                className={`btn-desktop rounded-[5px] px-3 py-1 text-[12px] ${
                  b.id === activeBlockId
                    ? "bg-[var(--bg-app)] font-semibold text-[var(--text-primary)]"
                    : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[var(--text-muted)]">Canvas</span>
            {BG_PRESETS.map((preset) => (
              <button
                key={preset.bg}
                type="button"
                title={preset.label}
                onClick={() => {
                  onChangeBackground(preset.bg);
                  onChangeBlocks((prev) =>
                    prev.map((b) => ({
                      ...b,
                      color: b.id === "h2" ? preset.subFg : preset.fg,
                    }))
                  );
                }}
                className={`btn-desktop h-4 w-4 rounded-full border border-[var(--border-strong)] ${
                  background === preset.bg
                    ? "ring-2 ring-[var(--accent-focus)] ring-offset-1"
                    : ""
                }`}
                style={{ backgroundColor: preset.bg }}
              />
            ))}
            <input
              type="color"
              value={background}
              onChange={(e) => onChangeBackground(e.target.value)}
              title="Custom background color"
              className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div
            className="mx-auto w-full rounded-[12px] border border-[var(--border)] p-10 transition-colors"
            style={{
              backgroundColor: background,
              maxWidth: `${maxWidth}px`,
            }}
          >
            <div className="space-y-6">
              {blocks.map((block) => {
                const isSelected = block.id === activeBlockId;
                return (
                  <div
                    key={block.id}
                    onClick={() => onSelectBlock(block.id)}
                    className={`rounded-[8px] p-2.5 transition ${
                      isSelected
                        ? "ring-2 ring-[var(--accent-focus)]"
                        : "hover:ring-1 hover:ring-[var(--border-strong)]"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between text-[11px] font-normal text-[#7a7a7a]">
                      <span>
                        {block.label} ·{" "}
                        {block.font ? block.font.family : "SF Pro / System UI"}
                      </span>
                      <span>
                        {block.size}px / {block.weight}
                      </span>
                    </div>
                    <textarea
                      rows={block.id === "body" ? 4 : 2}
                      value={block.text}
                      onChange={(e) =>
                        onChangeBlocks((prev) =>
                          prev.map((b) =>
                            b.id === block.id
                              ? { ...b, text: e.target.value }
                              : b
                          )
                        )
                      }
                      className="w-full resize-none bg-transparent outline-none"
                      style={{
                        fontFamily:
                          block.font?.cssFamily ??
                          '"SF Pro Display", "SF Pro Text", system-ui, -apple-system, sans-serif',
                        fontWeight: block.weight,
                        fontStyle: block.italic ? "italic" : "normal",
                        fontSize: `${block.size}px`,
                        lineHeight: block.lineHeight,
                        letterSpacing: `${block.letterSpacing}em`,
                        color: block.color,
                        textAlign: block.align,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Right Inspector & CSS Export */}
      <aside className="flex w-76 shrink-0 flex-col border-l border-[var(--border)] bg-[var(--bg-sidebar)]">
        <div className="flex h-12 shrink-0 items-center border-b border-[var(--border)] px-3">
          <div className="flex w-full rounded-[7px] bg-[var(--bg-control)] p-0.5">
            <button
              type="button"
              onClick={() => setRightTab("style")}
              className={`btn-desktop flex flex-1 items-center justify-center gap-1.5 rounded-[5px] py-1 text-[12px] ${
                rightTab === "style"
                  ? "bg-[var(--bg-app)] font-semibold text-[var(--text-primary)]"
                  : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              {selectedBlock.label} Style
            </button>
            <button
              type="button"
              onClick={() => setRightTab("export")}
              className={`btn-desktop flex flex-1 items-center justify-center gap-1.5 rounded-[5px] py-1 text-[12px] ${
                rightTab === "export"
                  ? "bg-[var(--bg-app)] font-semibold text-[var(--text-primary)]"
                  : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              Export CSS
            </button>
          </div>
        </div>

        {rightTab === "style" ? (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-[12px]">
            {/* Font Picker */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
                <span>Font Family</span>
                <span className="font-normal text-[var(--text-muted)]">
                  {allFontChoices.length}
                </span>
              </div>
              <input
                type="text"
                value={fontSearch}
                onChange={(e) => setFontSearch(e.target.value)}
                placeholder="Search local, Google, System, Adobe..."
                className="mb-2 h-8 w-full rounded-[7px] border border-[var(--border)] bg-[var(--bg-app)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-focus)]"
              />
              <div className="max-h-44 space-y-0.5 overflow-y-auto rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] p-1">
                {matchingChoices.map((choice, idx) => {
                  const active =
                    selectedBlock.font?.family === choice.family &&
                    selectedBlock.font?.source === choice.source;
                  return (
                    <button
                      key={`${choice.source}-${choice.family}-${idx}`}
                      type="button"
                      onClick={() => applyFontChoice(choice)}
                      className={`btn-desktop flex w-full items-center justify-between rounded-[6px] px-2 py-1 text-left text-[12px] ${
                        active
                          ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                          : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="truncate">{choice.family}</span>
                      <span className="ml-2 shrink-0 text-[10px] font-normal text-[var(--text-muted)] uppercase">
                        {choice.source}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Weight & Italic */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                  Weight ({selectedBlock.weight})
                </label>
                <select
                  value={selectedBlock.weight}
                  onChange={(e) =>
                    updateSelectedBlock({ weight: Number(e.target.value) })
                  }
                  className="btn-secondary h-8 w-full px-2 text-[12px] outline-none"
                >
                  {[300, 400, 600, 700, 800].map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                  Style
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedBlock({ italic: !selectedBlock.italic })
                  }
                  className={`btn-desktop h-8 w-full rounded-[7px] border text-[12px] ${
                    selectedBlock.italic
                      ? "border-[var(--accent-focus)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-link)]"
                      : "border-[var(--border)] bg-[var(--bg-app)] font-normal text-[var(--text-secondary)]"
                  }`}
                >
                  {selectedBlock.italic ? "Italic" : "Normal"}
                </button>
              </div>
            </div>

            {/* Sliders */}
            <div>
              <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Font Size</span>
                <span className="tabular-nums">{selectedBlock.size}px</span>
              </div>
              <input
                type="range"
                min={12}
                max={120}
                value={selectedBlock.size}
                onChange={(e) =>
                  updateSelectedBlock({ size: Number(e.target.value) })
                }
                className="h-1 w-full accent-[var(--accent)]"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Line Height</span>
                <span className="tabular-nums">
                  {selectedBlock.lineHeight.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.9}
                max={2.2}
                step={0.05}
                value={selectedBlock.lineHeight}
                onChange={(e) =>
                  updateSelectedBlock({ lineHeight: Number(e.target.value) })
                }
                className="h-1 w-full accent-[var(--accent)]"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Letter Spacing</span>
                <span className="tabular-nums">
                  {selectedBlock.letterSpacing.toFixed(2)}em
                </span>
              </div>
              <input
                type="range"
                min={-0.08}
                max={0.25}
                step={0.01}
                value={selectedBlock.letterSpacing}
                onChange={(e) =>
                  updateSelectedBlock({
                    letterSpacing: Number(e.target.value),
                  })
                }
                className="h-1 w-full accent-[var(--accent)]"
              />
            </div>

            {/* Color + Align */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Text Color
                </span>
                <input
                  type="color"
                  value={selectedBlock.color}
                  onChange={(e) =>
                    updateSelectedBlock({ color: e.target.value })
                  }
                  className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </div>

              <div className="flex h-7 items-center rounded-[7px] bg-[var(--bg-control)] p-0.5">
                {(
                  [
                    { key: "left", icon: AlignLeft },
                    { key: "center", icon: AlignCenter },
                    { key: "right", icon: AlignRight },
                  ] as const
                ).map(({ key, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateSelectedBlock({ align: key })}
                    className={`btn-desktop flex h-6 w-6 items-center justify-center rounded-[5px] ${
                      selectedBlock.align === key
                        ? "bg-[var(--bg-app)] text-[var(--text-primary)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                  </button>
                ))}
              </div>
            </div>

            {/* Container width */}
            <div className="border-t border-[var(--border)] pt-3">
              <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Container Width</span>
                <span className="tabular-nums">{maxWidth}px</span>
              </div>
              <input
                type="range"
                min={520}
                max={1200}
                step={20}
                value={maxWidth}
                onChange={(e) => onChangeMaxWidth(Number(e.target.value))}
                className="h-1 w-full accent-[var(--accent)]"
              />
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-[12px]">
            {exportHeadLinks && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    HTML &lt;head&gt; Links
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard("links", exportHeadLinks)}
                    className="btn-desktop inline-flex items-center gap-1 text-[11px] text-[var(--accent-link)] hover:underline"
                  >
                    {copiedKey === "links" ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    Copy
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] p-2.5 text-[11px] text-[var(--text-secondary)]">
                  {exportHeadLinks}
                </pre>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Generated CSS
                </span>
                <button
                  type="button"
                  onClick={() => copyToClipboard("css", exportCss)}
                  className="btn-desktop inline-flex items-center gap-1 text-[11px] text-[var(--accent-link)] hover:underline"
                >
                  {copiedKey === "css" ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Copy CSS
                </button>
              </div>
              <pre className="overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--bg-app)] p-2.5 text-[11px] text-[var(--text-secondary)]">
                {exportCss}
              </pre>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
