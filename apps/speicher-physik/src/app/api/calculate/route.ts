import { setImmediate } from "node:timers";
import type { AccessTier } from "@pv-access/core";

import { runHouseholdCalculation } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import type { CalculationProgressEvent } from "@/lib/calculationProgress";
import {
  ACCESS_UNAVAILABLE_MESSAGE,
  calculationAddress,
  checkCalculationAccess,
  loadPinnedFreeAddress,
} from "@/lib/calculationAccess";
import {
  CALCULATION_BUSY_CODE,
  SERVICE_UNAVAILABLE_CODE,
} from "@/app/(speicher)/calculate/calculationNotice";
import {
  CALCULATION_RATE_LIMIT_MESSAGE,
  parseCalculationSlot,
} from "@/lib/calculationGuard";
import { persistCompletedCalculation } from "@/lib/persistCompletedCalculation";
import { recordCalculationProvenance, type StoredPvForProvenance } from "@/lib/calculationProvenance";
import { storeRecordedYearSeries } from "@/lib/yearSeriesStore";
import { storeRecordedSolarDays } from "@/lib/solarDaysStore";
import { encodePvWeather } from "@/lib/pvWeatherArtifact";
import { storeRecordedPvWeather } from "@/lib/pvWeatherStore";
import {
  freezeReportAttribution,
  parseReportClient,
  type FrozenReportAttribution,
} from "@/lib/reportAttribution";
import { withValidatedAnnualConsumption } from "@/app/(speicher)/utils/annualConsumption";
import { assertValidHeatPumpConsumption } from "@/app/(speicher)/utils/heatPumpConsumption";

import { getServerUser } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * Platform maximum is 300s. The extra horizontal PVGIS query is capped at
 * two 10s attempts and overlaps the robustness pass. The solar artifact is
 * one awaited database call after the report and the year series. It does
 * not start another PVGIS request or another battery run.
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UNAUTHENTICATED_MESSAGE =
  "Bitte melden Sie sich an, um die Berechnung zu starten.";
const CLIENT_NAME_MESSAGE =
  "Bitte geben Sie Vorname und Nachname des Kunden ein.";
const COMPANY_PROFILE_MESSAGE =
  "Bitte ergänzen Sie den Firmennamen in Ihrem PVNAVIGATOR_-Profil.";

function withoutReportClient(params: unknown): {
  calculation: unknown;
  client: ReturnType<typeof parseReportClient>;
} {
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    return { calculation: params, client: null };
  }
  const record = { ...(params as Record<string, unknown>) };
  const client = parseReportClient(record.reportClient);
  delete record.reportClient;
  return { calculation: record, client };
}

type StreamMessage =
  | { type: "progress"; event: CalculationProgressEvent }
  | {
      type: "complete";
      payload: unknown;
      calculationId: string | null;
      accessTier: AccessTier | null;
      /** Present once a report row exists. Never claims success when the store failed. */
      yearSeries?: "stored" | "unavailable";
      /** Status only. The gzip solar year is not part of this message. */
      solarDays?: "stored" | "unavailable";
    }
  | {
      type: "error";
      message: string;
      /** Access reason or SERVICE_UNAVAILABLE_CODE; absent for calculation errors. */
      code?: string;
      freeAddress?: {
        label: string;
        street: string;
        houseNumber: string;
        postalCode: string;
        city: string;
      } | null;
      addressLimit?: number | null;
    };

export async function POST(request: Request): Promise<Response> {
  const user = await getServerUser();
  if (!user) {
    return Response.json({ message: UNAUTHENTICATED_MESSAGE }, { status: 401 });
  }

  let params: unknown;
  try {
    params = await request.json();
  } catch {
    return Response.json(
      { message: "Ungültige Anfrage." },
      { status: 400 }
    );
  }
  const { calculation, client } = withoutReportClient(params);

  let input: Parameters<typeof runHouseholdCalculation>[0];
  try {
    // Both checks run before the profile read, the access check, the run
    // slot, geocoding, PVGIS and persistence.
    input = assertValidHeatPumpConsumption(
      withValidatedAnnualConsumption(
        calculation as Parameters<typeof runHouseholdCalculation>[0]
      )
    );
  } catch (error) {
    return Response.json(
      {
        message:
          error instanceof Error ? error.message : "Ungültige Anfrage.",
      },
      { status: 400 }
    );
  }

  // Access decision on the server, from the entered address only. A refused
  // address fails here, before any physics run; nothing is pinned or counted.
  const address = calculationAddress(input);
  const supabase = await createServerSupabaseClient();
  const profile = await supabase
    .from("profiles")
    .select("account_kind, company_name")
    .eq("id", user.id)
    .maybeSingle();
  if (profile.error) {
    console.error("Failed to load profile for the report");
    return Response.json(
      { message: ACCESS_UNAVAILABLE_MESSAGE, code: SERVICE_UNAVAILABLE_CODE },
      { status: 503 }
    );
  }
  const reportAttribution: FrozenReportAttribution | null = freezeReportAttribution({
    accountKind: profile.data?.account_kind,
    companyName: profile.data?.company_name,
    client,
  });
  if (profile.data?.account_kind === "unternehmen" && !reportAttribution) {
    const company = typeof profile.data.company_name === "string"
      ? profile.data.company_name.trim()
      : "";
    return Response.json(
      { message: company ? CLIENT_NAME_MESSAGE : COMPANY_PROFILE_MESSAGE },
      { status: 400 }
    );
  }
  const access = await checkCalculationAccess(supabase, address);
  if (access.status === "unavailable") {
    return Response.json(
      { message: access.message, code: SERVICE_UNAVAILABLE_CODE },
      { status: 503 }
    );
  }
  if (access.status === "denied") {
    const freeAddress =
      access.decision.reason === "free_address_mismatch"
        ? await loadPinnedFreeAddress(supabase as never)
        : null;
    return Response.json(
      {
        message: access.message,
        code: access.decision.reason,
        freeAddress,
        addressLimit: access.decision.subscription?.addressLimit ?? null,
      },
      { status: 403 }
    );
  }

  const slotResult = await supabase.rpc("acquire_calculation_run");
  if (slotResult.error) {
    console.error("acquire_calculation_run failed");
    return Response.json(
      { message: ACCESS_UNAVAILABLE_MESSAGE, code: SERVICE_UNAVAILABLE_CODE },
      { status: 503 },
    );
  }
  const slot = parseCalculationSlot(slotResult.data);
  if (slot.status === "unauthenticated") {
    return Response.json({ message: UNAUTHENTICATED_MESSAGE }, { status: 401 });
  }
  if (slot.status === "limited") {
    return Response.json(
      { message: CALCULATION_RATE_LIMIT_MESSAGE, code: CALCULATION_BUSY_CODE },
      {
        status: 429,
        headers: { "Retry-After": String(slot.retryAfterSeconds) },
      },
    );
  }
  if (slot.status !== "acquired") {
    return Response.json(
      { message: ACCESS_UNAVAILABLE_MESSAGE, code: SERVICE_UNAVAILABLE_CODE },
      { status: 503 },
    );
  }
  const releaseSlot = () => {
    void supabase.rpc("release_calculation_run", { p_id: slot.id }).then(({ error }) => {
      if (error) console.error("release_calculation_run failed");
    });
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (message: StreamMessage) => {
        if (closed) return;
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(message)}\n\n`)
        );
      };

      controller.enqueue(encoder.encode(": connected\n\n"));
      const ping = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          closed = true;
        }
      }, 1000);

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        controller.close();
      };

      void runHouseholdCalculation(input, async (event) => {
        send({ type: "progress", event });
        await new Promise<void>((resolve) => {
          setImmediate(resolve);
        });
      })
        .then(async ({ payload, yearSeries, solarDays, pvWeather }) => {
          // The PV profile is kept for every completed calculation: the
          // robustness continuation reads it, and Speicherwert v1 accepts a
          // source calculation only with its stored PV. A failed encode or
          // store does not withhold the report; that calculation then needs
          // a new run before Speicherwert can use it.
          let encodedPvWeather: ReturnType<typeof encodePvWeather> | null = null;
          if (pvWeather) {
            try {
              encodedPvWeather = encodePvWeather(pvWeather);
            } catch (error) {
              console.error("PV weather encode failed", error);
            }
          }
          if (payload.robustnessContinuation && encodedPvWeather) {
            payload.robustnessContinuation = {
              ...payload.robustnessContinuation,
              pvWeatherFormat: encodedPvWeather.formatVersion,
              pvWeatherSha256: encodedPvWeather.sha256,
            };
          }
          // Only a successful run reaches the record step; a failed run never
          // pins the free address or consumes a subscription address.
          const recorded = await persistCompletedCalculation({
            userId: user.id,
            input,
            payload,
            address,
            reportAttribution,
          });
          if (recorded.status === "denied") {
            // A parallel request settled the decision first (e.g. pinned a
            // different free address). The result is withheld, like the
            // pre-check would have done.
            const freeAddress =
              recorded.reason === "free_address_mismatch"
                ? await loadPinnedFreeAddress(supabase as never)
                : null;
            send({
              type: "error",
              message: recorded.message,
              code: recorded.reason,
              freeAddress,
              addressLimit: recorded.addressLimit,
            });
            return;
          }
          if (recorded.status === "failed") {
            // The record step (and with it the access accounting) did not
            // run. Withholding the result keeps the rules enforceable even
            // while the database function is unavailable.
            send({
              type: "error",
              message: ACCESS_UNAVAILABLE_MESSAGE,
              code: SERVICE_UNAVAILABLE_CODE,
            });
            return;
          }
          // Awaited before the response closes. A failed year-series write
          // does not remove the report or the two day profiles.
          const stored = await storeRecordedYearSeries(supabase, {
            calculationId: recorded.calculationId,
            series: yearSeries,
            householdLoadPipeline: payload.householdLoadPipeline,
          });
          let solarStatus: "stored" | "unavailable" = "unavailable";
          try {
            const solarStored = await storeRecordedSolarDays(supabase, {
              calculationId: recorded.calculationId,
              solarDays,
            });
            solarStatus = solarStored.status;
          } catch (error) {
            console.error(
              "Solar days store failed",
              recorded.calculationId,
              error,
            );
          }
          let storedPv: StoredPvForProvenance = null;
          if (encodedPvWeather) {
            const weatherStored = await storeRecordedPvWeather(supabase, {
              calculationId: recorded.calculationId,
              encoded: encodedPvWeather,
            });
            if (weatherStored.status !== "stored") {
              console.error(
                "PV weather store failed",
                recorded.calculationId,
              );
            } else {
              storedPv = {
                formatVersion: encodedPvWeather.formatVersion,
                sha256: encodedPvWeather.sha256,
              };
            }
          }
          // Last write of the request: binds the calculation to exactly the
          // row and PV written above (Speicherwert source provenance). Never
          // withholds the report; a missing record means "recalculate" there.
          await recordCalculationProvenance({
            userId: user.id,
            calculationId: recorded.calculationId,
            row: recorded.row,
            pv: storedPv,
          });
          send({
            type: "complete",
            payload,
            calculationId: recorded.calculationId,
            accessTier: recorded.tier,
            yearSeries: stored.status,
            solarDays: solarStatus,
          });
        })
        .catch((error: unknown) => {
          if (error instanceof TypeError && error.message === "fetch failed") {
            console.error("Calculation upstream request failed", error);
            send({
              type: "error",
              message: "Die Berechnung konnte einen benötigten Dienst nicht erreichen. Bitte versuchen Sie es erneut.",
              code: SERVICE_UNAVAILABLE_CODE,
            });
            return;
          }
          send({
            type: "error",
            message:
              error instanceof Error
                ? error.message
                : "Die Berechnung ist fehlgeschlagen. Bitte versuchen Sie es erneut.",
          });
        })
        .finally(() => {
          releaseSlot();
          close();
        });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
