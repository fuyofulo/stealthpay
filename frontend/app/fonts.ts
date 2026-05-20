// Font declarations consumed by the layout. Each call generates an @font-face
// rule plus a CSS custom property (the .variable name). The variable is then
// referenced by the [data-font="<id>"] blocks in app/globals.css to compose
// body + heading + mono pairings.
//
// `preload: false` keeps alt fonts off the critical path — Next.js still emits
// the @font-face rule but the actual file is only downloaded when something on
// the page resolves to that font-family.
//
// Note: next/font's compile-time plugin requires every option to be a literal
// expression in the call site, so the option arrays are inlined per font.

import {
  Bricolage_Grotesque,
  DM_Mono,
  DM_Sans,
  DM_Serif_Display,
  EB_Garamond,
  Fraunces,
  IBM_Plex_Mono,
  IBM_Plex_Sans,
  Instrument_Sans,
  Instrument_Serif,
  Inter,
  JetBrains_Mono,
  Lexend,
  Manrope,
  Onest,
  Outfit,
  Playfair_Display,
  Sora,
  Space_Grotesk,
  Space_Mono
} from "next/font/google";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

// Defaults (preloaded for the initial paint).
export const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap"
});
export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jetbrains-mono",
  display: "swap"
});

// Alt sans bodies (lazy). Geist comes from the official `geist` package because
// next/font/google does not ship it in Next 14.2; it exports its own variable
// names internally (--font-geist-sans / --font-geist-mono).
export const geist = GeistSans;
export const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
  preload: false
});
export const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-dm-sans",
  display: "swap",
  preload: false
});
export const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-sans",
  display: "swap",
  preload: false
});
export const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-manrope",
  display: "swap",
  preload: false
});
export const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bricolage",
  display: "swap",
  preload: false
});
export const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-instrument-sans",
  display: "swap",
  preload: false
});
export const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-outfit",
  display: "swap",
  preload: false
});
export const lexend = Lexend({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-lexend",
  display: "swap",
  preload: false
});
export const onest = Onest({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-onest",
  display: "swap",
  preload: false
});
export const sora = Sora({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sora",
  display: "swap",
  preload: false
});

// Serif / display
export const dmSerifDisplay = DM_Serif_Display({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-dm-serif",
  display: "swap",
  preload: false
});
export const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-instrument-serif",
  display: "swap",
  preload: false
});
export const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-fraunces",
  display: "swap",
  preload: false
});
export const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-playfair",
  display: "swap",
  preload: false
});
export const garamond = EB_Garamond({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-garamond",
  display: "swap",
  preload: false
});

// Mono
export const geistMono = GeistMono;
export const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
  preload: false
});
export const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-dm-mono",
  display: "swap",
  preload: false
});
export const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
  preload: false
});

// Joined class string applied to <html> so every font-family variable is
// available globally regardless of which palette is active.
export const allFontVariables = [
  inter,
  jetbrainsMono,
  geist,
  geistMono,
  spaceGrotesk,
  spaceMono,
  dmSans,
  dmSerifDisplay,
  dmMono,
  plexSans,
  plexMono,
  manrope,
  bricolage,
  instrumentSans,
  instrumentSerif,
  fraunces,
  playfairDisplay,
  outfit,
  lexend,
  garamond,
  onest,
  sora
]
  .map((font) => font.variable)
  .join(" ");
