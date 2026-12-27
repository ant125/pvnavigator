import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const user = vi.hoisted(() => ({ current: null as null | { id: string; email: string } }));
vi.mock("@/lib/auth", () => ({ getServerUser: async () => user.current }));

import { AUTH_RETURN_SPEICHERWERT, getHubKontoUrl, getHubLoginUrlForSpeicherwert, getHubSignOutUrl, getHubSignupUrl } from "@pv-auth/session";

import { AccountActionsContent, AccountActionsFallback } from "./AccountActions";

const render = async () => renderToStaticMarkup(await AccountActionsContent());

beforeEach(() => {
  user.current = null;
});

describe("landing account entries (shared session)", () => {
  it("signed out: links to the Hub sign-in and sign-up, nothing else", async () => {
    const html = await render();
    expect(html).toContain(`href="${getHubLoginUrlForSpeicherwert().replace(/&/g, "&amp;")}"`);
    expect(html).toContain(`href="${getHubSignupUrl()}"`);
    expect(html).toContain(">Anmelden<");
    expect(html).toContain(">Konto erstellen<");
    expect(html).not.toContain("Abmelden");
    expect(html).not.toContain("Mein Konto");
    expect(html).not.toContain("<form");
  });

  it("signed in: account link and a POST sign-out to the Hub, without any personal data", async () => {
    user.current = { id: "00000000-0000-4000-8000-000000000001", email: "person@example.test" };
    const html = await render();
    expect(html).toContain(`href="${getHubKontoUrl()}"`);
    expect(html).toContain(">Mein Konto<");
    expect(html).toMatch(/<form action="[^"]*" method="post"/);
    expect(html).toContain(getHubSignOutUrl({ returnTo: AUTH_RETURN_SPEICHERWERT }).replace(/&/g, "&amp;"));
    expect(html).toContain(">Abmelden<");
    expect(html).not.toContain(">Anmelden<");
    expect(html).not.toContain("person@example.test");
    expect(html).not.toContain(user.current.id);
  });

  it("while the session is read, shows neither sign-in nor account links", () => {
    const html = renderToStaticMarkup(<AccountActionsFallback />);
    expect(html).not.toMatch(/<a |<button|Anmelden|Konto/);
  });
});
