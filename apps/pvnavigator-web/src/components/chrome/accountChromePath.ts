/**
 * Pages in the account frame: the signed-in account and feedback. The public
 * Hub, sign-in and /admin keep the site chrome.
 */
export function isAccountChromePath(path: string | null): boolean {
  if (!path) return false;
  return ["/konto", "/feedback"].some((root) => path === root || path.startsWith(`${root}/`));
}

/**
 * The homepage has its own unframed chrome in the same family, as the
 * SPEICHERGRENZE start page does. Other public pages keep the site chrome.
 */
export function isHomeChromePath(path: string | null): boolean {
  return path === "/";
}
