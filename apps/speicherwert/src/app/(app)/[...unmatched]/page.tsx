import { notFound } from "next/navigation";

/**
 * Keeps unknown URLs inside the application frame. With separate root layouts
 * for the landing page and the application, an unmatched URL would otherwise
 * fall through to Next's unstyled default 404 page.
 */
export default function UnmatchedPage(): never {
  notFound();
}
