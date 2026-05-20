import type { Metadata } from "next";
import "@/app/globals.css";
import { allFontVariables } from "@/app/fonts";
import { AppHeader } from "@/components/AppHeader";
import { ThemePicker } from "@/components/ThemePicker";
import { UmbraProvider } from "@/components/UmbraProvider";
import { WalletProvider } from "@/components/WalletProvider";
import { USDC_SYMBOL } from "@/lib/solana";

export const metadata: Metadata = {
  title: "Stealthpay",
  description: `Private ${USDC_SYMBOL} payment pages on Solana, powered by Umbra Privacy.`
};

// Inline script that runs before React hydrates so the chosen palette + font
// are applied to <html> synchronously and the user never sees a flash.
// Keep the dark palette id list in sync with lib/palettes.ts.
const NO_FLASH_SCRIPT = `(function() {
  try {
    var THEME_KEY = "stealthpay:theme";
    var FONT_KEY = "stealthpay:font";
    var DEFAULT_THEME = "navy-mustard";
    var DEFAULT_FONT = "inter";
    var DARK = ["navy-mustard","burgundy-olive","coral-teal","aubergine-camel","forest-blush","charcoal-mustard","klein-blue","frida","plum-lime"];
    var theme = window.localStorage.getItem(THEME_KEY) || DEFAULT_THEME;
    var font = window.localStorage.getItem(FONT_KEY) || DEFAULT_FONT;
    var root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.font = font;
    if (DARK.indexOf(theme) >= 0) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  } catch (e) {}
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={allFontVariables}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT }} />
      </head>
      <body>
        <WalletProvider>
          <UmbraProvider>
            <div className="min-h-screen bg-background">
              <AppHeader />
              {children}
            </div>
            <ThemePicker />
          </UmbraProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
