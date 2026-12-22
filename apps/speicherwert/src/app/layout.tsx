import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { getHubOrigin, getMethodikUrl } from "@pv-auth/session";

import { SessionBar } from "@/components/SessionBar";

import "./globals.css";

/* Same UI face as the SPEICHERGRENZE workspace (/calculate, /result). */
const uiFont = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sw-ui",
});

export const metadata: Metadata = {
  title: "SPEICHERWERT | PVNAVIGATOR_",
  description: "Finanzieller Nutzen von Batteriespeichern.",
  robots: { index: false, follow: false },
};

const footerLink =
  "inline-flex min-h-11 items-center text-sm text-ink-secondary transition-colors hover:text-ink hover:underline hover:underline-offset-2 md:min-h-0";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const hub = getHubOrigin();
  return (
    <html lang="de" className={uiFont.variable}>
      <body className="antialiased">
        <div className="flex min-h-screen min-w-0 flex-col overflow-x-clip bg-canvas text-ink">
          <div className="mx-auto flex min-h-screen w-full min-w-0 max-w-frame flex-col px-4 py-2 sm:px-6 sm:pt-3 sm:pb-4 lg:px-8">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col border border-line-strong bg-canvas">
              <SessionBar />
              <main className="min-w-0 flex-1">{children}</main>
              <footer className="min-w-0 border-t border-line bg-canvas">
                <div className="flex flex-col gap-3 px-layout-gap py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <a
                    href={hub}
                    className="font-mono text-[11px] font-medium tracking-[0.16em] text-ink sm:text-xs sm:tracking-[0.18em]"
                  >
                    PVNAVIGATOR_
                  </a>
                  <nav aria-label="Rechtliches" className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <a href={getMethodikUrl()} className={footerLink}>
                      Methodik
                    </a>
                    <a href={`${hub}/feedback`} className={footerLink}>
                      Feedback geben
                    </a>
                    <a href={`${hub}/kontakt`} className={footerLink}>
                      Kontakt
                    </a>
                    <a href={`${hub}/impressum`} className={footerLink}>
                      Impressum
                    </a>
                    <a href={`${hub}/datenschutz`} className={footerLink}>
                      Datenschutz
                    </a>
                  </nav>
                </div>
              </footer>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
