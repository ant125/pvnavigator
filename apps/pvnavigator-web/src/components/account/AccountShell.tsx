import type { ReactNode } from "react";

import { AuthEnvMissing } from "@/components/auth/AuthEnvMissing";
import type { AccountNavState } from "@/lib/accountWorkspace";
import { AccountNav } from "./AccountNav";

export function AccountUnavailable() {
  return (
    <div className="ac-page">
      <header className="ac-intro">
        <div>
          <h1>Mein Konto</h1>
        </div>
      </header>
      <div className="hub-panel max-w-lg p-6 sm:p-8">
        <AuthEnvMissing />
      </div>
    </div>
  );
}

export function AccountShell({
  title,
  subtitle,
  nav,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  nav: AccountNavState;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="ac-page">
      <header className="ac-intro">
        <div className="min-w-0">
          <h1>{title}</h1>
          {subtitle ? <p className="ac-subtitle">{subtitle}</p> : null}
        </div>
        {actions ? <div className="ac-intro-actions">{actions}</div> : null}
      </header>
      <AccountNav {...nav} />
      {children}
    </div>
  );
}
