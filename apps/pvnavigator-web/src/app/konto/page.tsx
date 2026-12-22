import { redirect } from "next/navigation";

import { kontoRedirectTarget } from "@/lib/kontoRedirect";

type SearchParams = Promise<{ hinweis?: string | string[]; profil?: string | string[] }>;

/** `/konto` has no page of its own: „Meine Berechnungen“ is the default account page. */
export default async function KontoPage({ searchParams }: { searchParams: SearchParams }) {
  redirect(kontoRedirectTarget(await searchParams));
}
