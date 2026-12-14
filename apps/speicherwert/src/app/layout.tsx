import type { Metadata } from "next";

import { SessionBar } from "@/components/SessionBar";

import "./globals.css";

// User-visible product name is not decided yet (branding.mdc); the page uses
// the descriptive German term only.
export const metadata: Metadata = {
  title: "Finanzieller Speichernutzen | PVNAVIGATOR_",
  description: "In Vorbereitung: finanzieller Nutzen von Batteriespeichern.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de">
      <body className="min-h-screen antialiased">
        <SessionBar />
        {children}
      </body>
    </html>
  );
}
