// Palette catalog. Each entry pairs 2–3 distinct hues the way you'd pair
// pieces in an outfit: a confident base, a statement primary in a
// contrasting hue, and a supporting accent that ties the look together.
//
// CSS variable values live in app/globals.css as [data-theme="<id>"]
// blocks. This file is only metadata the picker UI needs.

export type PaletteScheme = "light" | "dark";

export type Palette = {
  id: string;
  name: string;
  description: string;
  scheme: PaletteScheme;
  // Hex colors for the picker's preview swatches.
  preview: {
    background: string;
    foreground: string;
    primary: string;
    accent: string;
  };
};

export const DEFAULT_PALETTE_ID = "navy-mustard";
export const THEME_STORAGE_KEY = "stealthpay:theme";

export const palettes: Palette[] = [
  // ---------- Editorial / fashion pairings ----------
  {
    id: "navy-mustard",
    name: "Navy & Mustard",
    description: "Deep navy suiting with a mustard tie. Editorial classic.",
    scheme: "dark",
    preview: { background: "#0f1d36", foreground: "#f5e9c8", primary: "#d4a017", accent: "#c2956a" }
  },
  {
    id: "burgundy-olive",
    name: "Burgundy & Olive",
    description: "Library reading room. Olive wool against burgundy velvet.",
    scheme: "dark",
    preview: { background: "#1f2410", foreground: "#ede5cb", primary: "#7a2f3a", accent: "#c19a3d" }
  },
  {
    id: "coral-teal",
    name: "Coral & Teal",
    description: "Resort wear. Coral linen on deep ocean teal.",
    scheme: "dark",
    preview: { background: "#0d3a3a", foreground: "#fef3e0", primary: "#ff7f5c", accent: "#f4c430" }
  },
  {
    id: "sage-terracotta",
    name: "Sage & Terracotta",
    description: "Earth and clay. Soft sage shirt with terracotta accents.",
    scheme: "light",
    preview: { background: "#f7f2e8", foreground: "#3a2a1f", primary: "#c2502c", accent: "#8a9a73" }
  },
  {
    id: "aubergine-camel",
    name: "Aubergine & Camel",
    description: "Velvet drape. Deep aubergine grounded by camel cashmere.",
    scheme: "dark",
    preview: { background: "#2e1830", foreground: "#f0e0c8", primary: "#c19a6b", accent: "#c87f8d" }
  },
  {
    id: "forest-blush",
    name: "Forest & Blush",
    description: "Botanical greenhouse. Dusty pink rose on hunter green.",
    scheme: "dark",
    preview: { background: "#1a2e22", foreground: "#f4ebe0", primary: "#d99a98", accent: "#cda74a" }
  },
  {
    id: "charcoal-mustard",
    name: "Charcoal & Mustard",
    description: "Workshop apron. Mustard canvas tools on dark charcoal.",
    scheme: "dark",
    preview: { background: "#1f1f1f", foreground: "#f0e6cf", primary: "#ddb52c", accent: "#b04a2c" }
  },
  {
    id: "lavender-rust",
    name: "Lavender & Rust",
    description: "Provincial market. Lavender bunches with rust pottery.",
    scheme: "light",
    preview: { background: "#ebe4f3", foreground: "#2d1c3a", primary: "#b8543d", accent: "#c8a14e" }
  },

  // ---------- Art / cultural references ----------
  {
    id: "klein-blue",
    name: "Klein Blue",
    description: "Yves Klein's IKB monochrome with a single sunflower accent.",
    scheme: "dark",
    preview: { background: "#002fa7", foreground: "#f5f2e8", primary: "#ffc107", accent: "#f5f2e8" }
  },
  {
    id: "frida",
    name: "Frida",
    description: "Mexican modernism. Cobalt courtyards, magenta blooms, sunflower trim.",
    scheme: "dark",
    preview: { background: "#1d2c8b", foreground: "#f4ead4", primary: "#d92e7b", accent: "#f5c542" }
  },
  {
    id: "wes-anderson",
    name: "Wes Anderson",
    description: "Grand Budapest. Salmon walls, olive concierge uniforms, powder blue trim.",
    scheme: "light",
    preview: { background: "#f4c0b8", foreground: "#3d2a36", primary: "#5d6a3a", accent: "#a8c0d0" }
  },
  {
    id: "mid-century",
    name: "Mid-Century",
    description: "1960s suburb. Avocado green, mustard, walnut brown on cream.",
    scheme: "light",
    preview: { background: "#f5ead4", foreground: "#2e2014", primary: "#758d4f", accent: "#d4a946" }
  },
  {
    id: "bauhaus",
    name: "Bauhaus",
    description: "Primary triad. Cobalt blue, signal red, signal yellow on cream.",
    scheme: "light",
    preview: { background: "#f5f0e0", foreground: "#0a0a0a", primary: "#1a4ec7", accent: "#ffc107" }
  },
  {
    id: "marsala",
    name: "Marsala",
    description: "Pantone 2015. Marsala wine, moss sage, brushed gold on linen.",
    scheme: "light",
    preview: { background: "#f3eadb", foreground: "#2a1f17", primary: "#964f4c", accent: "#8a9263" }
  },

  // ---------- Bold contemporary ----------
  {
    id: "memphis",
    name: "Memphis",
    description: "Postmodern pop. Hot pink, electric cyan, lemon on white.",
    scheme: "light",
    preview: { background: "#fbf8ee", foreground: "#0a0a0a", primary: "#f72585", accent: "#06d6f5" }
  },
  {
    id: "tangerine-denim",
    name: "Tangerine & Denim",
    description: "70s americana. Tangerine corduroy with bleached denim.",
    scheme: "light",
    preview: { background: "#f8efe1", foreground: "#1f3a5f", primary: "#f97d3b", accent: "#3a6fa5" }
  },
  {
    id: "living-coral",
    name: "Living Coral",
    description: "Pantone 2019. Coral on warm ivory, grounded with deep teal.",
    scheme: "light",
    preview: { background: "#fef3e0", foreground: "#094646", primary: "#ff6f61", accent: "#1d8585" }
  },
  {
    id: "plum-lime",
    name: "Plum & Lime",
    description: "Electric eveningwear. Lime silk against deep plum velvet.",
    scheme: "dark",
    preview: { background: "#2a0e3f", foreground: "#f4ead4", primary: "#c5e000", accent: "#d99a98" }
  },
  {
    id: "sienna-sky",
    name: "Sienna & Sky",
    description: "Mediterranean afternoon. Burnt sienna terracotta under chalk sky.",
    scheme: "light",
    preview: { background: "#d8e8ed", foreground: "#3a2418", primary: "#b34626", accent: "#cd9b4a" }
  },
  {
    id: "powder-wine",
    name: "Powder & Wine",
    description: "Couture salon. Wine red lipstick on powder pink silk.",
    scheme: "light",
    preview: { background: "#f7e0e3", foreground: "#2e1218", primary: "#722f3a", accent: "#2e2e2e" }
  }
];

export function getPalette(id: string | undefined | null): Palette {
  return palettes.find((p) => p.id === id) ?? palettes[0];
}
