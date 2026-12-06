"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BatteryMedium } from "lucide-react";
import { AccountKindProvider, type StoredAccountKind } from "../accountKind";
import type { ReactNode } from "react";
import { getHubOrigin } from "@pv-auth/session";

import { HeaderAccount, type HeaderAccountProps } from "./HeaderAccount";
import { useHeaderCtaState, HeaderCtaProvider } from "./headerCtaContext";

const btnEnergy =
  "inline-flex items-center justify-center bg-accent hover:bg-accent-hover text-white font-semibold transition-colors duration-200";

/** Desktop-only: on 320–430px the CTA collides with account controls, and /calculate + /result already have in-flow actions. */
const headerCtaClass = `${btnEnergy} max-md:hidden shrink-0 whitespace-nowrap rounded-sm px-4 py-2.5 text-center text-sm leading-none sm:py-2 sm:leading-normal`;

const footerLink =
  "inline-flex min-h-11 items-center text-sm text-ink-secondary transition-colors hover:text-ink hover:underline hover:underline-offset-2 md:min-h-0";

const footerLinkActive =
  "inline-flex min-h-11 items-center text-sm font-medium text-ink md:min-h-0";

const brandWordmarkLink =
  "inline-block cursor-pointer rounded-sm bg-transparent px-1 -mx-1 text-ink no-underline transition-colors duration-150 hover:bg-accent/[0.06] hover:text-accent hover:no-underline focus:no-underline focus-visible:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function footerLinkClass(active: boolean) {
  return active ? footerLinkActive : footerLink;
}

function BrandMark() {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-accent">
      <BatteryMedium className="h-6 w-6 text-white" strokeWidth={2} aria-hidden />
    </div>
  );
}

function HeaderWordmark({ tight = false }: { tight?: boolean }) {
  return (
    <span
      className={`flex min-w-0 items-baseline whitespace-nowrap font-mono font-semibold leading-[1.1] text-ink sm:text-xs sm:tracking-[0.16em] ${
        tight
          ? "text-[9px] tracking-normal sm:text-xs"
          : "text-[11px] tracking-[0.06em]"
      }`}
    >
      <a href="https://pvnavigator.de" className={brandWordmarkLink}>
        PVNAVIGATOR_
      </a>
      <span
        className={`font-normal tracking-normal text-ink-muted sm:mx-[0.3125rem] ${
          tight ? "mx-px" : "mx-0.5"
        }`}
        aria-hidden
      >
        /
      </span>
      <Link href="/" className={brandWordmarkLink}>
        SPEICHERGRENZE
      </Link>
    </span>
  );
}

function isAnalysisWorkspace(pathname: string): boolean {
  return (
    pathname === "/calculate" ||
    pathname === "/result" ||
    pathname.startsWith("/result/")
  );
}

function HeaderCta() {
  const pathname = usePathname();
  const { reportActive, resetRef } = useHeaderCtaState();
  const isCalculateRoute = pathname === "/calculate";
  const isResultRoute =
    pathname === "/result" || pathname.startsWith("/result/");
  const showNewCalculation = isResultRoute || reportActive;

  if (showNewCalculation) {
    if (isResultRoute) {
      return (
        <Link href="/calculate" className={headerCtaClass}>
          Neue Berechnung
        </Link>
      );
    }
    return (
      <button
        type="button"
        className={headerCtaClass}
        onClick={() => resetRef?.current?.()}
      >
        Neue Berechnung
      </button>
    );
  }

  if (isCalculateRoute || pathname === "/") {
    return null;
  }

  return (
    <Link href="/calculate" className={headerCtaClass}>
      Speicher berechnen
    </Link>
  );
}

type ShellFrameProps = Omit<HeaderAccountProps, "compact"> & {
  children: ReactNode;
  profileIncomplete?: boolean;
  accountKind?: StoredAccountKind;
};

function ShellFrame({
  children,
  authenticated,
  userEmail,
  loginHref,
  signupHref,
  accountHref,
  signOutHref,
  profileIncomplete = false,
}: ShellFrameProps) {
  const pathname = usePathname();
  const isCalculateRoute = pathname === "/calculate";
  const workspace = isAnalysisWorkspace(pathname);
  const methodikRoute =
    pathname === "/methodik" || pathname.startsWith("/methodik/");
  const methodikActive =
    pathname === "/methodik" ||
    (pathname.startsWith("/methodik/") && pathname !== "/methodik/referenz");

  const tightWordmark = isCalculateRoute && !authenticated;

  const headerNav = (
    <>
      <HeaderWordmark tight={tightWordmark} />

      <div
        className={
          workspace
            ? "sg-print-hide flex min-w-0 shrink-0 items-center justify-end gap-3"
            : "flex min-w-0 w-full flex-wrap items-center justify-end gap-1.5 sm:w-auto sm:gap-4"
        }
      >
        <HeaderAccount
          authenticated={authenticated}
          userEmail={userEmail}
          loginHref={loginHref}
          signupHref={signupHref}
          accountHref={accountHref}
          signOutHref={signOutHref}
          compact={workspace}
        />
        <HeaderCta />
      </div>
    </>
  );

  const hubOrigin = getHubOrigin();
  const calculateFooterBody = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <a
        href="https://pvnavigator.de"
        className={`font-mono text-[11px] font-medium tracking-[0.16em] sm:text-xs sm:tracking-[0.18em] ${brandWordmarkLink}`}
      >
        PVNAVIGATOR_
      </a>
      <nav
        aria-label="Rechtliches"
        className="flex flex-wrap items-center gap-x-5 gap-y-1"
      >
        <a href={`${hubOrigin}/feedback`} className={footerLink}>
          Feedback geben
        </a>
        <a href={`${hubOrigin}/kontakt`} className={footerLink}>
          Kontakt
        </a>
        <a href={`${hubOrigin}/impressum`} className={footerLink}>
          Impressum
        </a>
        <a href={`${hubOrigin}/datenschutz`} className={footerLink}>
          Datenschutz
        </a>
      </nav>
    </div>
  );

  const homeFooterBody = (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <div className="flex flex-col items-start gap-1">
        <Link href="/" className={`font-mono text-xs font-semibold tracking-[0.16em] ${brandWordmarkLink}`}>SPEICHERGRENZE</Link>
        <a href="https://pvnavigator.de" className="text-xs text-ink-muted hover:text-ink hover:underline hover:underline-offset-2">by PVNAVIGATOR_</a>
      </div>
      <nav aria-label="Unterlagen und Rechtliches" className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <Link href="/methodik" className={footerLink}>Methodik</Link>
        <Link href="/methodik/referenz" className={footerLink}>Referenz</Link>
        <a href={`${hubOrigin}/feedback`} className={footerLink}>Feedback geben</a>
        <a href={`${hubOrigin}/kontakt`} className={footerLink}>Kontakt</a>
        <a href={`${hubOrigin}/impressum`} className={footerLink}>Impressum</a>
        <a href={`${hubOrigin}/datenschutz`} className={footerLink}>Datenschutz</a>
      </nav>
    </div>
  );

  const footerBody = (
    <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between md:gap-16">
      <div className="max-w-sm">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <BrandMark />
          <span className="font-semibold text-ink">SPEICHERGRENZE</span>
        </Link>
        <div className="mt-1.5 md:mt-0 md:pl-[2.625rem]">
          <Link
            href="https://pvnavigator.de"
            rel="noopener noreferrer"
            className="block text-xs text-ink-muted transition-colors hover:text-ink hover:underline hover:underline-offset-2 md:mt-0.5"
          >
            by PVNAVIGATOR_
          </Link>
          <p className="mt-4 text-sm leading-relaxed text-ink-secondary md:mt-3">
            15-Minuten-Zeitschritte
            <br />
            15 Wetterjahre
            <br />
            Validierung mit 27 Referenzhaushalten
          </p>
        </div>
      </div>

      <nav
        aria-label="Unterlagen"
        className="border-t border-line-soft pt-6 md:border-t-0 md:pt-1"
      >
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
          Unterlagen
        </p>
        <ul className="mt-2 flex flex-col md:mt-3 md:gap-2.5">
          <li>
            <Link href="/methodik" className={footerLinkClass(methodikActive)}>
              Methodik
            </Link>
          </li>
          <li>
            <Link
              href="/methodik/referenz"
              className={footerLinkClass(pathname === "/methodik/referenz")}
            >
              Referenz
            </Link>
          </li>
          <li>
            <a href={`${hubOrigin}/feedback`} className={footerLink}>
              Feedback geben
            </a>
          </li>
        </ul>
      </nav>
    </div>
  );

  const shell = (
    <>
      <header
        className={
          workspace
            ? "sticky top-0 z-50 flex min-h-sg-calculate-header flex-col border-b border-line bg-canvas"
            : "sticky top-0 z-50 bg-canvas"
        }
      >
        <div
          className={
            /*
              The row stretches over the full header height and centres its
              content, so the optional "Neue Berechnung" button of the result
              state cannot move the wordmark or the account link.
            */
            workspace
              ? `flex min-w-0 flex-1 items-center justify-between px-layout-gap py-2 sm:gap-3 ${
                  tightWordmark ? "gap-1" : "gap-2"
                }`
              : "mx-auto w-full min-w-0 max-w-frame px-4 sm:px-6 lg:px-8"
          }
        >
          {workspace ? (
            headerNav
          ) : (
            <div className="flex min-w-0 flex-col gap-2 border-b border-line py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:py-2.5">
              {headerNav}
            </div>
          )}
        </div>
      </header>

      {profileIncomplete ? (
        <p role="status" className="border-b border-line bg-surface px-4 py-3 text-sm text-ink-secondary">
          Bitte ergänzen Sie Ihr PVNAVIGATOR_-Profil. Ihre Berechnungen bleiben verfügbar.{" "}
          <a href={`${accountHref}/profil`} className="font-semibold text-ink underline">Profil ausfüllen</a>
        </p>
      ) : null}

      <main className="min-w-0 flex-1">{children}</main>

      <footer
        className={
          workspace
            ? "min-w-0 border-t border-line bg-canvas"
            : "min-w-0 border-t border-line bg-surface"
        }
      >
        <div
          className={
            workspace
              ? "px-layout-gap py-2.5"
              : pathname === "/"
                ? "mx-auto w-full min-w-0 max-w-frame px-4 py-4 sm:px-6 lg:px-8"
                : "mx-auto w-full min-w-0 max-w-frame px-4 py-8 sm:px-6 md:pt-10 md:pb-8 lg:px-8"
          }
        >
          {workspace ? calculateFooterBody : pathname === "/" ? homeFooterBody : footerBody}
        </div>
      </footer>
    </>
  );

  return (
    <div
      className={`flex min-h-screen min-w-0 flex-col bg-canvas text-ink ${
        methodikRoute ? "" : "overflow-x-clip"
      } ${pathname === "/" ? "sg-calculate-chrome" : ""}`}
    >
      {workspace ? (
        <div className="sg-calculate-chrome mx-auto flex min-h-screen w-full min-w-0 max-w-frame flex-col px-4 py-2 sm:px-6 sm:pt-3 sm:pb-4 lg:px-8">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col border border-line-strong bg-canvas">
            {shell}
          </div>
        </div>
      ) : (
        shell
      )}
    </div>
  );
}

export function SpeicherShell({
  children,
  authenticated,
  userEmail,
  loginHref,
  signupHref,
  accountHref,
  signOutHref,
  profileIncomplete,
  accountKind = null,
}: ShellFrameProps) {
  return (
    <AccountKindProvider kind={accountKind}>
      <HeaderCtaProvider>
        <ShellFrame
          authenticated={authenticated}
          userEmail={userEmail}
          loginHref={loginHref}
          signupHref={signupHref}
          accountHref={accountHref}
          signOutHref={signOutHref}
          profileIncomplete={profileIncomplete}
        >
          {children}
        </ShellFrame>
      </HeaderCtaProvider>
    </AccountKindProvider>
  );
}
