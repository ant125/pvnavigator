import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter } from "next/font/google";

import { AccountFooter } from "@/components/chrome/AccountFooter";
import { AccountHeader } from "@/components/chrome/AccountHeader";
import { HomeFooter } from "@/components/chrome/HomeFooter";
import { HomeHeader } from "@/components/chrome/HomeHeader";
import { SiteChrome } from "@/components/chrome/SiteChrome";
import { SiteFooter } from "@/components/chrome/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { accountProfileFromRow, profileNeedsCompletion } from "@/lib/accountProfile";
import { getServerUser } from "@/lib/auth";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";

import "./globals.css";
import "./account.css";
import "./home.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const hubMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-hub-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PVNAVIGATOR_ – Intelligente Photovoltaik-Analyse",
  description:
    "Speicheroptimierung, Wirtschaftlichkeitsanalyse und Dachbewertung — verständlich, unabhängig und datenbasiert.",
};

/** Header reads Supabase session via cookies — avoid static caching for wrong auth UI. */
export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerUser();
  let profilePrompt = false;
  if (user && isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const profile = await supabase.from("profiles").select("account_kind, given_name, family_name, company_name").eq("id", user.id).maybeSingle();
    profilePrompt = !profile.error && profileNeedsCompletion(accountProfileFromRow(profile.data));
  }

  return (
    <html lang="de">
      <body className={`${inter.variable} ${hubMono.variable} antialiased bg-[#FAFBFC] text-[#0F172A]`}>
        <SiteChrome
          siteHeader={<SiteHeader userEmail={user?.email ?? null} />}
          siteFooter={<SiteFooter />}
          accountHeader={<AccountHeader userEmail={user?.email ?? null} />}
          accountFooter={<AccountFooter />}
          homeHeader={<HomeHeader userEmail={user?.email ?? null} />}
          homeFooter={<HomeFooter />}
          profilePrompt={profilePrompt}
        >
          {children}
        </SiteChrome>
      </body>
    </html>
  );
}
