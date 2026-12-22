"use client";

const headerAuthLink =
  "inline-flex min-h-11 items-center whitespace-nowrap text-sm text-ink-secondary transition-colors hover:text-ink sm:min-h-0";

/** Guest row of the framed pages: 12px type below sm so both links stay beside the wordmark. */
const headerAuthLinkCompact =
  "inline-flex min-h-11 items-center whitespace-nowrap text-xs text-ink-secondary transition-colors hover:text-ink sm:min-h-0 sm:text-sm";

const headerAccountLink =
  "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-semibold text-ink transition-colors hover:text-ink-secondary sm:min-h-0";

const headerSignOutBtn =
  "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-sm px-1 py-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink sm:min-h-0 sm:border sm:border-line-strong sm:px-3 sm:hover:bg-surface-muted";

export type HeaderAccountProps = {
  authenticated: boolean;
  userEmail: string | null;
  loginHref: string;
  signupHref: string;
  accountHref: string;
  signOutHref: string;
  /** /calculate and /result: only the account link. Other routes keep email + sign-out. */
  compact?: boolean;
  /** Framed pages: one header row, so sign-out is hidden below sm and guests get the small links. */
  singleRow?: boolean;
};

export function HeaderAccount({
  authenticated,
  userEmail,
  loginHref,
  signupHref,
  accountHref,
  signOutHref,
  compact = false,
  singleRow = compact,
}: HeaderAccountProps) {
  if (authenticated) {
    if (compact) {
      return (
        <a href={accountHref} className={headerAccountLink}>
          Mein Konto
        </a>
      );
    }

    return (
      <div
        className={`flex min-w-0 items-center justify-end gap-1.5 sm:gap-3 ${singleRow ? "" : "flex-wrap"}`}
      >
        <a href={accountHref} className={headerAccountLink}>
          Mein Konto
        </a>
        {userEmail ? (
          <span
            className="hidden max-w-[11rem] truncate text-xs text-ink-muted lg:inline"
            title={userEmail}
          >
            {userEmail}
          </span>
        ) : null}
        <form action={signOutHref} method="post" className={singleRow ? "max-sm:hidden" : undefined}>
          <button type="submit" className={headerSignOutBtn}>
            Abmelden
          </button>
        </form>
      </div>
    );
  }

  return (
    <div
      className={
        singleRow
          ? "flex min-w-0 items-center gap-1.5 sm:gap-3"
          : "flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-3"
      }
    >
      <a href={loginHref} className={singleRow ? headerAuthLinkCompact : headerAuthLink}>
        Anmelden
      </a>
      {/* Below 360px only one link fits; the sign-in page offers sign-up. */}
      <a href={signupHref} className={singleRow ? `${headerAuthLinkCompact} max-[360px]:hidden` : headerAuthLink}>
        Konto erstellen
      </a>
    </div>
  );
}
