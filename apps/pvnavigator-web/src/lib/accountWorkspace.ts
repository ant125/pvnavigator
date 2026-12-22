import { accountProfileFromRow, emptyAccountProfile, type AccountProfileView } from "@/lib/accountProfile";
import { isAdminSession } from "@/lib/admin";
import { CALCULATION_LIST_SELECT, type CalculationListRow } from "@/lib/calculationsList";
import { loadOwnFeedbackUnread } from "@/lib/feedbackServer";
import { readOwnTrustpilotInvitation } from "@/lib/trustpilotInvitationServer";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/serviceRole";

/** What the account navigation shows besides its fixed entries. */
export type AccountNavState = { unread: number | null; isAdmin: boolean };

export async function loadAccountNav(): Promise<AccountNavState> {
  const supabase = await createServerSupabaseClient();
  const [unread, isAdmin] = await Promise.all([loadOwnFeedbackUnread(), isAdminSession(supabase)]);
  return { unread, isAdmin };
}

export async function loadAccountProfile(userId: string): Promise<AccountProfileView> {
  const supabase = await createServerSupabaseClient();
  const profileResult = await supabase.from("profiles").select("account_kind, given_name, family_name, company_name").eq("id", userId).maybeSingle();
  if (profileResult.error) {
    console.error("Failed to load profile");
    return emptyAccountProfile();
  }
  return accountProfileFromRow(profileResult.data);
}

/** `unknown`: the check itself failed; never shown as "no invoices". */
export type InvoiceAvailability = "available" | "none" | "unknown";

export async function loadInvoiceAvailability(userId: string): Promise<InvoiceAvailability> {
  const admin = createServiceRoleClient();
  if (!admin) {
    console.error("Invoice check skipped: service-role key not configured");
    return "unknown";
  }
  const supabase = await createServerSupabaseClient();
  const [customer, invoice] = await Promise.all([
    supabase.from("stripe_customers").select("user_id").maybeSingle(),
    admin.from("stripe_invoices").select("stripe_invoice_id").eq("user_id", userId).limit(1),
  ]);
  if (customer.error || invoice.error) {
    console.error("Failed to load invoice history", customer.error ?? invoice.error);
    return "unknown";
  }
  return customer.data && (invoice.data?.length ?? 0) > 0 ? "available" : "none";
}

export type AccountCalculationsData = {
  calculations: CalculationListRow[];
  loadError: boolean;
  trustpilotShow: boolean;
  trustpilotRecordShown: boolean;
};

export async function loadAccountCalculations(userId: string): Promise<AccountCalculationsData> {
  const supabase = await createServerSupabaseClient();
  const loadCalculations = async () => {
    const rows: CalculationListRow[] = [];
    for (let offset = 0; ; offset += 500) {
      const result = await supabase.from("calculations").select(CALCULATION_LIST_SELECT)
        .eq("user_id", userId).order("updated_at", { ascending: false })
        .order("id", { ascending: true }).range(offset, offset + 499);
      if (result.error) return { data: null, error: result.error };
      rows.push(...(result.data as unknown as CalculationListRow[]));
      if (result.data.length < 500) return { data: rows, error: null };
    }
  };
  const [calculations, trustpilot] = await Promise.all([loadCalculations(), readOwnTrustpilotInvitation()]);
  if (calculations.error) console.error("Failed to load calculations", calculations.error);
  return {
    calculations: calculations.data ?? [],
    loadError: Boolean(calculations.error),
    trustpilotShow: trustpilot.show,
    trustpilotRecordShown: trustpilot.recordShown,
  };
}
