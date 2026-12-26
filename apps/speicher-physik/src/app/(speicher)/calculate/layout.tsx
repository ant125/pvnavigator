import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getHubLoginUrlForSpeicherCalculate } from "@pv-auth/session";

import { getServerUser } from "@/lib/auth";
import { isPvgisInterruptionActive } from "@/lib/pvgisInterruption";

import { PvgisAvailabilityNotice } from "./PvgisAvailabilityNotice";

export const maxDuration = 300;

/**
 * The scheduled-interruption check reads the clock, so this segment is rendered
 * per request and is never prerendered or cached across the window boundary.
 */
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: ReactNode }) {
  /*
    Checked before sign-in: a visitor must not log in and fill in a form only to
    learn that the external PVGIS data service is down. Saved calculations and
    results live on other routes and are not affected.
  */
  if (isPvgisInterruptionActive()) {
    return <PvgisAvailabilityNotice />;
  }
  const user = await getServerUser();
  if (!user) {
    redirect(getHubLoginUrlForSpeicherCalculate());
  }
  return <>{children}</>;
}
