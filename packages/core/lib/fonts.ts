// Font palette catalog. Each entry composes a body sans, a heading face,
// and a monospaced face. CSS variable values live in app/globals.css as
// [data-font="<id>"] blocks; this file is only metadata the picker needs.

export type FontPalette = {
  id: string;
  name: string;
  description: string;
  // Display labels (what the user sees on the card)
  body: string;
  heading: string;
  mono: string;
  // CSS variable names used to render the preview rows in the picker.
  // These match what the corresponding [data-font="<id>"] block sets.
  vars: {
    body: string;     // e.g. "var(--font-inter)"
    heading: string;
    mono: string;
  };
};

export const DEFAULT_FONT_ID = "inter";
export const FONT_STORAGE_KEY = "stealthpay:font";

export const fontPalettes: FontPalette[] = [
  {
    id: "inter",
    name: "Inter",
    description: "Modern sans default. Crisp, neutral, ubiquitous in product UI.",
    body: "Inter",
    heading: "Inter",
    mono: "JetBrains Mono",
    vars: {
      body: "var(--font-inter)",
      heading: "var(--font-inter)",
      mono: "var(--font-jetbrains-mono)"
    }
  },
  {
    id: "geist",
    name: "Geist",
    description: "Vercel's house typeface. Optical refinements at small sizes.",
    body: "Geist",
    heading: "Geist",
    mono: "Geist Mono",
    vars: {
      body: "var(--font-geist-sans)",
      heading: "var(--font-geist-sans)",
      mono: "var(--font-geist-mono)"
    }
  },
  {
    id: "space",
    name: "Space Grotesk",
    description: "Square-shouldered grotesk + Space Mono. Distinctive retro-modern.",
    body: "Space Grotesk",
    heading: "Space Grotesk",
    mono: "Space Mono",
    vars: {
      body: "var(--font-space-grotesk)",
      heading: "var(--font-space-grotesk)",
      mono: "var(--font-space-mono)"
    }
  },
  {
    id: "dm-editorial",
    name: "DM Editorial",
    description: "DM Sans body + DM Serif Display heading. Serif/sans pairing.",
    body: "DM Sans",
    heading: "DM Serif Display",
    mono: "DM Mono",
    vars: {
      body: "var(--font-dm-sans)",
      heading: "var(--font-dm-serif)",
      mono: "var(--font-dm-mono)"
    }
  },
  {
    id: "plex",
    name: "IBM Plex",
    description: "Plex Sans body, Plex Sans heading, Plex Mono. IBM's full stack.",
    body: "IBM Plex Sans",
    heading: "IBM Plex Sans",
    mono: "IBM Plex Mono",
    vars: {
      body: "var(--font-plex-sans)",
      heading: "var(--font-plex-sans)",
      mono: "var(--font-plex-mono)"
    }
  },
  {
    id: "manrope",
    name: "Manrope",
    description: "Single family — Manrope across the board. Minimalist consistency.",
    body: "Manrope",
    heading: "Manrope",
    mono: "JetBrains Mono",
    vars: {
      body: "var(--font-manrope)",
      heading: "var(--font-manrope)",
      mono: "var(--font-jetbrains-mono)"
    }
  },
  {
    id: "bricolage",
    name: "Bricolage",
    description: "Bricolage Grotesque — editorial wide proportions with variable axes.",
    body: "Bricolage Grotesque",
    heading: "Bricolage Grotesque",
    mono: "JetBrains Mono",
    vars: {
      body: "var(--font-bricolage)",
      heading: "var(--font-bricolage)",
      mono: "var(--font-jetbrains-mono)"
    }
  },
  {
    id: "instrument",
    name: "Instrument",
    description: "Instrument Sans body + Instrument Serif heading. New editorial pair.",
    body: "Instrument Sans",
    heading: "Instrument Serif",
    mono: "JetBrains Mono",
    vars: {
      body: "var(--font-instrument-sans)",
      heading: "var(--font-instrument-serif)",
      mono: "var(--font-jetbrains-mono)"
    }
  },
  {
    id: "fraunces",
    name: "Fraunces · Inter",
    description: "Variable serif Fraunces headings on Inter body. High contrast.",
    body: "Inter",
    heading: "Fraunces",
    mono: "JetBrains Mono",
    vars: {
      body: "var(--font-inter)",
      heading: "var(--font-fraunces)",
      mono: "var(--font-jetbrains-mono)"
    }
  },
  {
    id: "playfair",
    name: "Playfair · Manrope",
    description: "Playfair Display magazine headings on Manrope body.",
    body: "Manrope",
    heading: "Playfair Display",
    mono: "JetBrains Mono",
    vars: {
      body: "var(--font-manrope)",
      heading: "var(--font-playfair)",
      mono: "var(--font-jetbrains-mono)"
    }
  },
  {
    id: "outfit",
    name: "Outfit",
    description: "Outfit — geometric variable sans with Geist Mono for code.",
    body: "Outfit",
    heading: "Outfit",
    mono: "Geist Mono",
    vars: {
      body: "var(--font-outfit)",
      heading: "var(--font-outfit)",
      mono: "var(--font-geist-mono)"
    }
  },
  {
    id: "lexend",
    name: "Lexend",
    description: "Lexend — designed for readability and reduced reading distress.",
    body: "Lexend",
    heading: "Lexend",
    mono: "JetBrains Mono",
    vars: {
      body: "var(--font-lexend)",
      heading: "var(--font-lexend)",
      mono: "var(--font-jetbrains-mono)"
    }
  },
  {
    id: "garamond",
    name: "Garamond · Inter",
    description: "EB Garamond classical headings on Inter body. Old-world meets new.",
    body: "Inter",
    heading: "EB Garamond",
    mono: "JetBrains Mono",
    vars: {
      body: "var(--font-inter)",
      heading: "var(--font-garamond)",
      mono: "var(--font-jetbrains-mono)"
    }
  },
  {
    id: "onest",
    name: "Onest",
    description: "Onest — newer geometric sans, paired with Geist Mono.",
    body: "Onest",
    heading: "Onest",
    mono: "Geist Mono",
    vars: {
      body: "var(--font-onest)",
      heading: "var(--font-onest)",
      mono: "var(--font-geist-mono)"
    }
  },
  {
    id: "sora",
    name: "Sora",
    description: "Sora — clean geometric sans with Plex Mono.",
    body: "Sora",
    heading: "Sora",
    mono: "IBM Plex Mono",
    vars: {
      body: "var(--font-sora)",
      heading: "var(--font-sora)",
      mono: "var(--font-plex-mono)"
    }
  }
];

export function getFontPalette(id: string | undefined | null): FontPalette {
  return fontPalettes.find((p) => p.id === id) ?? fontPalettes[0];
}
