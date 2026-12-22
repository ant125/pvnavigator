"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import type { AccountNavState } from "@/lib/accountWorkspace";

const under = (root: string) => (path: string) => path === root || path.startsWith(`${root}/`);

const items = [
  { href: "/konto/berechnungen", label: "Meine Berechnungen", match: under("/konto/berechnungen") },
  { href: "/feedback", label: "Feedback & Support", match: under("/feedback") },
  { href: "/konto/profil", label: "Profil & Rechnungen", match: under("/konto/profil") },
];

/** Every account function has its place here; „Administration“ only for administrators. */
export function AccountNav({ unread, isAdmin }: AccountNavState) {
  const path = usePathname();
  return (
    <nav className="ac-tabs" aria-label="Mein Konto">
      {items.map((item) => {
        const showUnread = item.href === "/feedback" && unread != null && unread > 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.match(path) ? "page" : undefined}
            aria-label={showUnread ? `Feedback & Support, ${unread} ungelesene Antworten` : undefined}
          >
            {item.label}
            {showUnread ? <span className="ac-tab-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span> : null}
          </Link>
        );
      })}
      {isAdmin ? <Link href="/admin">Administration</Link> : null}
    </nav>
  );
}
