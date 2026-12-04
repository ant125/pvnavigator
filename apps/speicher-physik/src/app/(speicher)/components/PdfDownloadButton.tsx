"use client";

import { useRef, useState } from "react";

import { BTN_SECONDARY } from "@/app/(speicher)/calculate/formStyles";
import {
  filenameFromContentDisposition,
  pdfBytesAreComplete,
} from "@/pdf/pdfDownload";

type Phase = "idle" | "loading" | "error";

const PDF_FAILED = "Das PDF konnte nicht erstellt werden. Bitte versuchen Sie es erneut.";
// Chrome reads the blob after click() returns. Revoking in that same turn can drop the file.
const REVOKE_AFTER_MS = 40_000;

function releaseDownload(url: string, anchor: HTMLAnchorElement) {
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    anchor.remove();
  }, REVOKE_AFTER_MS);
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string" && body.message.trim()) {
      return body.message;
    }
  } catch {
    /* The body is not the JSON error contract. */
  }
  return PDF_FAILED;
}

export function PdfDownloadButton({
  calculationId,
}: {
  calculationId: string | null;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);

  async function download() {
    if (busy.current) return;
    if (!calculationId) {
      setPhase("error");
      setMessage(
        "Der Bericht wurde nicht gespeichert. Das PDF kann nicht erstellt werden.",
      );
      return;
    }

    busy.current = true;
    setPhase("loading");
    setMessage(null);
    try {
      const response = await fetch(`/api/calculations/${calculationId}/pdf`, {
        method: "GET",
        headers: { Accept: "application/pdf" },
      });
      if (!response.ok) {
        throw new Error(await errorMessage(response));
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!pdfBytesAreComplete(bytes)) {
        throw new Error(PDF_FAILED);
      }
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download =
        filenameFromContentDisposition(response.headers.get("Content-Disposition")) ??
        "SPEICHERGRENZE.pdf";
      document.body.appendChild(anchor);
      try {
        anchor.click();
      } catch (error) {
        URL.revokeObjectURL(url);
        anchor.remove();
        throw error;
      }
      // Each download keeps its own URL. A later report must not revoke this one.
      releaseDownload(url, anchor);
      setPhase("idle");
    } catch (error) {
      setPhase("error");
      setMessage(
        error instanceof Error && error.message
          ? error.message
          : PDF_FAILED,
      );
    } finally {
      busy.current = false;
    }
  }

  const label =
    phase === "loading"
      ? "PDF wird erstellt …"
      : phase === "error"
        ? "Erneut versuchen"
        : "PDF herunterladen";

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <button
        type="button"
        className={BTN_SECONDARY}
        onClick={() => {
          void download();
        }}
        disabled={phase === "loading"}
        aria-busy={phase === "loading" || undefined}
      >
        {label}
      </button>
      {phase === "error" && message ? (
        <p role="alert" className="max-w-sm text-sm leading-relaxed text-warning">
          {message}
        </p>
      ) : null}
    </div>
  );
}
