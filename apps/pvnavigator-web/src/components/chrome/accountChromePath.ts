/**
 * Pages in the account frame: the signed-in account and feedback. The public
 * Hub, sign-in and /admin keep the site chrome.
 */
export function isAccountChromePath(path: string | null): boolean {
  if (!path) return false;
  return ["/konto", "/feedback"].some((root) => path === root || path.startsWith(`${root}/`));
}
