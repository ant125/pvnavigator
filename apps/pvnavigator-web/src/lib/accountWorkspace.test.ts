import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { answers, state } = vi.hoisted(() => ({
  answers: {} as Record<string, { data: unknown; error: { message: string } | null }>,
  state: { serviceRole: true },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/feedbackServer", () => ({ loadOwnFeedbackUnread: async () => 0 }));
vi.mock("@/lib/trustpilotInvitationServer", () => ({ readOwnTrustpilotInvitation: async () => ({ show: false, recordShown: false }) }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    from: (table: string) => ({ select: () => ({ maybeSingle: async () => answers[table] }) }),
  }),
}));
vi.mock("@/lib/supabase/serviceRole", () => ({
  createServiceRoleClient: () =>
    state.serviceRole
      ? { from: (table: string) => ({ select: () => ({ eq: () => ({ limit: async () => answers[table] }) }) }) }
      : null,
}));

import { loadInvoiceAvailability } from "./accountWorkspace";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  state.serviceRole = true;
  answers.stripe_customers = { data: { user_id: "u" }, error: null };
  answers.stripe_invoices = { data: [{ stripe_invoice_id: "in_1" }], error: null };
});
afterEach(() => vi.restoreAllMocks());

describe("invoices of an account", () => {
  it("are available only with a customer and an invoice", async () => {
    expect(await loadInvoiceAvailability("u")).toBe("available");
    answers.stripe_invoices = { data: [], error: null };
    expect(await loadInvoiceAvailability("u")).toBe("none");
    answers.stripe_customers = { data: null, error: null };
    expect(await loadInvoiceAvailability("u")).toBe("none");
  });

  it("are unknown, not missing, when the check fails", async () => {
    answers.stripe_invoices = { data: null, error: { message: "timeout" } };
    expect(await loadInvoiceAvailability("u")).toBe("unknown");
    answers.stripe_invoices = { data: [], error: null };
    answers.stripe_customers = { data: null, error: { message: "timeout" } };
    expect(await loadInvoiceAvailability("u")).toBe("unknown");
    state.serviceRole = false;
    expect(await loadInvoiceAvailability("u")).toBe("unknown");
  });
});
