"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isAccountChromePath, isHomeChromePath } from "./accountChromePath";

/**
 * Chooses the chrome by path: the account frame for /konto… and
 * /feedback…, the home chrome for /, the site header and footer everywhere
 * else. All variants are rendered on the server and passed in; only the
 * choice happens here.
 */
export function SiteChrome({
  siteHeader,
  siteFooter,
  accountHeader,
  accountFooter,
  homeHeader,
  homeFooter,
  profilePrompt,
  children,
}: {
  siteHeader: ReactNode;
  siteFooter: ReactNode;
  accountHeader: ReactNode;
  accountFooter: ReactNode;
  homeHeader: ReactNode;
  homeFooter: ReactNode;
  profilePrompt: boolean;
  children: ReactNode;
}) {
  const path = usePathname();
  const prompt = (
    <p role="status" className="hub-notice">
      Bitte ergänzen Sie Ihr Profil. Ihre Berechnungen bleiben verfügbar.{" "}
      <Link href="/konto/profil" className="font-semibold underline">Profil ausfüllen</Link>
    </p>
  );

  if (isAccountChromePath(path)) {
    return (
      <div className="account-chrome" data-chrome="account">
        <div className="account-frame">
          {accountHeader}
          {profilePrompt ? <div className="ac-prompt">{prompt}</div> : null}
          <main className="ac-main">{children}</main>
          {accountFooter}
        </div>
      </div>
    );
  }

  if (isHomeChromePath(path)) {
    return (
      <div className="home-chrome" data-chrome="home">
        {homeHeader}
        {profilePrompt ? <div className="hm-prompt"><div className="hm-wrap">{prompt}</div></div> : null}
        <main className="hm-main">{children}</main>
        {homeFooter}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col" data-chrome="site">
      {siteHeader}
      <main className="flex-1">
        {profilePrompt ? (
          <div className="mx-auto w-full max-w-[1120px] px-4 pt-4 [&_a]:text-[#36533c]">{prompt}</div>
        ) : null}
        {children}
      </main>
      {siteFooter}
    </div>
  );
}
