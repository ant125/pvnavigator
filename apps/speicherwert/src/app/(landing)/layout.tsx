import type { Metadata, Viewport } from "next";
import { DM_Mono, Manrope } from "next/font/google";

import "./landing.css";

/*
 * Own root layout of the public landing page. Fonts and styles are loaded
 * only here; the calculation application (`(app)`) uses its own root layout.
 * Moving between the two is a full page load, so no style can leak across.
 */
const sans = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-lp-sans",
});

const mono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-lp-mono",
});

export const metadata: Metadata = {
  title: "SPEICHERWERT | PVNAVIGATOR_",
  description: "Finanzieller Nutzen von Batteriespeichern.",
  robots: { index: false, follow: false },
};

/** The header honours the device safe-area insets (notch, home indicator). */
export const viewport: Viewport = { viewportFit: "cover" };

export default function LandingLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
