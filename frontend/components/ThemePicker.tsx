"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Check, Palette, Type, X } from "lucide-react";
import {
  DEFAULT_PALETTE_ID,
  THEME_STORAGE_KEY,
  palettes,
  type Palette as PaletteType
} from "@/lib/palettes";
import {
  DEFAULT_FONT_ID,
  FONT_STORAGE_KEY,
  fontPalettes,
  type FontPalette
} from "@/lib/fonts";

const DARK_IDS = new Set(palettes.filter((p) => p.scheme === "dark").map((p) => p.id));

type Tab = "colors" | "fonts";

function applyPalette(id: string) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = id;
  document.documentElement.classList.toggle("dark", DARK_IDS.has(id));
}

function applyFont(id: string) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.font = id;
}

export function ThemePicker() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("colors");
  const [activePalette, setActivePalette] = useState<string>(DEFAULT_PALETTE_ID);
  const [activeFont, setActiveFont] = useState<string>(DEFAULT_FONT_ID);

  // Sync state to whatever the no-flash scripts set on <html>.
  useEffect(() => {
    const themeId =
      document.documentElement.dataset.theme ||
      window.localStorage.getItem(THEME_STORAGE_KEY) ||
      DEFAULT_PALETTE_ID;
    const fontId =
      document.documentElement.dataset.font ||
      window.localStorage.getItem(FONT_STORAGE_KEY) ||
      DEFAULT_FONT_ID;

    setActivePalette(themeId);
    setActiveFont(fontId);
    applyPalette(themeId);
    applyFont(fontId);
  }, []);

  // ESC closes the panel.
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function selectPalette(palette: PaletteType) {
    setActivePalette(palette.id);
    applyPalette(palette.id);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, palette.id);
    } catch {
      /* private mode etc. */
    }
  }

  function selectFont(palette: FontPalette) {
    setActiveFont(palette.id);
    applyFont(palette.id);
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, palette.id);
    } catch {
      /* private mode etc. */
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Pick a theme"
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-5 right-5 z-50 inline-flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <Palette className="h-5 w-5" aria-hidden="true" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="Close theme picker"
            className="flex-1 bg-background/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <aside
            role="dialog"
            aria-label="Theme picker"
            className="flex w-full max-w-md flex-col border-l border-border bg-background shadow-2xl"
          >
            <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold">Theme studio</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Live preview. Your selections are saved in this browser.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </header>

            <div role="tablist" className="flex border-b border-border bg-card px-2 pt-2">
              <TabButton
                active={tab === "colors"}
                onClick={() => setTab("colors")}
                icon={<Palette className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Colors"
                count={palettes.length}
              />
              <TabButton
                active={tab === "fonts"}
                onClick={() => setTab("fonts")}
                icon={<Type className="h-3.5 w-3.5" aria-hidden="true" />}
                label="Fonts"
                count={fontPalettes.length}
              />
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {tab === "colors" ? (
                <ColorList active={activePalette} onSelect={selectPalette} />
              ) : (
                <FontList active={activeFont} onSelect={selectFont} />
              )}
            </div>

            <footer className="border-t border-border px-5 py-3 text-[11px] text-muted-foreground">
              Active: <span className="font-mono">{activePalette}</span>
              <span className="mx-2 opacity-50">·</span>
              <span className="font-mono">{activeFont}</span>
            </footer>
          </aside>
        </div>
      ) : null}
    </>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  count
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`relative inline-flex items-center gap-2 rounded-t-md px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
        active
          ? "bg-background text-foreground"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {label}
      <span className="rounded-sm border border-border/60 px-1 text-[10px] opacity-75">{count}</span>
    </button>
  );
}

function ColorList({
  active,
  onSelect
}: {
  active: string;
  onSelect: (p: PaletteType) => void;
}) {
  return (
    <ul className="grid gap-3">
      {palettes.map((palette) => {
        const selected = palette.id === active;
        return (
          <li key={palette.id}>
            <button
              type="button"
              onClick={() => onSelect(palette)}
              aria-pressed={selected}
              className={`group flex w-full items-center gap-4 rounded-lg border px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                selected ? "border-primary bg-accent" : "border-border bg-card hover:bg-accent/60"
              }`}
            >
              <Swatches palette={palette} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{palette.name}</span>
                  <span className="rounded-sm border border-border/60 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                    {palette.scheme}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{palette.description}</p>
              </div>
              {selected ? <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Swatches({ palette }: { palette: PaletteType }) {
  const { background, foreground, primary, accent } = palette.preview;
  return (
    <div
      aria-hidden="true"
      className="grid h-10 w-10 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden rounded-md border border-border"
    >
      <span style={{ backgroundColor: background }} />
      <span style={{ backgroundColor: primary }} />
      <span style={{ backgroundColor: accent }} />
      <span style={{ backgroundColor: foreground }} />
    </div>
  );
}

function FontList({
  active,
  onSelect
}: {
  active: string;
  onSelect: (p: FontPalette) => void;
}) {
  return (
    <ul className="grid gap-3">
      {fontPalettes.map((palette) => {
        const selected = palette.id === active;
        const headingStyle: CSSProperties = { fontFamily: palette.vars.heading };
        const bodyStyle: CSSProperties = { fontFamily: palette.vars.body };
        const monoStyle: CSSProperties = { fontFamily: palette.vars.mono };

        return (
          <li key={palette.id}>
            <button
              type="button"
              onClick={() => onSelect(palette)}
              aria-pressed={selected}
              className={`group flex w-full flex-col gap-2 rounded-lg border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                selected ? "border-primary bg-accent" : "border-border bg-card hover:bg-accent/60"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-lg font-semibold leading-tight" style={headingStyle}>
                  {palette.name}
                </span>
                {selected ? <Check className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> : null}
              </div>
              <p className="text-xs text-muted-foreground">{palette.description}</p>
              <div className="mt-1 space-y-0.5 text-sm">
                <p style={bodyStyle}>Send 0.05 USDC privately. The quick brown fox.</p>
                <p className="text-xs" style={monoStyle}>
                  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v · 5,432,109
                </p>
              </div>
              <div className="flex flex-wrap gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                <span className="rounded-sm border border-border/60 px-1.5 py-0.5">{palette.body}</span>
                {palette.heading !== palette.body ? (
                  <span className="rounded-sm border border-border/60 px-1.5 py-0.5">{palette.heading}</span>
                ) : null}
                <span className="rounded-sm border border-border/60 px-1.5 py-0.5">{palette.mono}</span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
