import {
  AUTH_RETURN_SPEICHERWERT,
  getHubKontoUrl,
  getHubLoginUrlForSpeicherwert,
  getHubOrigin,
  getHubSignOutUrl,
} from "@pv-auth/session";

import { getServerUser } from "@/lib/auth";

/** Header with the shared session state. Credentials are handled on the Hub only. */
export async function SessionBar() {
  const user = await getServerUser();
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <a href={getHubOrigin()} className="font-semibold tracking-tight text-ink">
          PVNAVIGATOR_
        </a>
        {user ? (
          <nav className="flex items-center gap-4 text-sm">
            <a href={getHubKontoUrl()} className="text-ink-secondary hover:text-ink">
              Konto
            </a>
            <form method="post" action={getHubSignOutUrl({ returnTo: AUTH_RETURN_SPEICHERWERT })}>
              <button type="submit" className="text-ink-secondary hover:text-ink">
                Abmelden
              </button>
            </form>
          </nav>
        ) : (
          <a
            href={getHubLoginUrlForSpeicherwert()}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
          >
            Anmelden
          </a>
        )}
      </div>
    </header>
  );
}
