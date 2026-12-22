import { INVOICE_HISTORY_HINTS } from "./billing/invoicePortal";

/** Default account page. */
export const ACCOUNT_HOME_PATH = "/konto/berechnungen";
/** Personal data, access and invoices. */
export const ACCOUNT_PROFILE_PATH = "/konto/profil";
export const ACCOUNT_INVOICES_PATH = `${ACCOUNT_PROFILE_PATH}#rechnungen`;

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

/**
 * Target of `/konto`. Existing links, sign-in returns and billing returns
 * point there: the profile and invoice answers keep their page, everything
 * else opens the calculations.
 */
export function kontoRedirectTarget(params: { profil?: Param; hinweis?: Param } = {}): string {
  const profile = first(params.profil);
  if (profile === "gespeichert" || profile === "ungueltig") return `${ACCOUNT_PROFILE_PATH}?profil=${profile}`;
  const hint = first(params.hinweis);
  if (hint && Object.hasOwn(INVOICE_HISTORY_HINTS, hint)) return `${ACCOUNT_PROFILE_PATH}?hinweis=${hint}#rechnungen`;
  return ACCOUNT_HOME_PATH;
}
