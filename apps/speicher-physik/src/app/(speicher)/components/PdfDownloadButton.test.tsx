/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PdfDownloadButton } from "./PdfDownloadButton";

const CALC_ID = "22222222-2222-4222-8222-222222222222";
const PDF = new TextEncoder().encode("%PDF-1.7\ntrailer\n%%EOF\n");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function pdfResponse(body: Uint8Array = PDF): Response {
  const bytes = new Uint8Array(body.byteLength);
  bytes.set(body);
  return new Response(bytes.buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition":
        "attachment; filename=\"SPEICHERGRENZE.pdf\"; filename*=UTF-8''SPEICHERGRENZE.pdf",
    },
  });
}

describe("PdfDownloadButton download handoff", () => {
  let host: HTMLDivElement;
  let root: Root;
  const revoked: string[] = [];
  let blobCount = 0;

  beforeEach(() => {
    revoked.length = 0;
    blobCount = 0;
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => pdfResponse()),
    );
    URL.createObjectURL = vi.fn(() => {
      blobCount += 1;
      return `blob:report-${blobCount}`;
    });
    URL.revokeObjectURL = vi.fn((url: string) => {
      revoked.push(url);
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function clickDownload() {
    const button = host.querySelector("button");
    if (!button) throw new Error("missing download button");
    await act(async () => {
      button.click();
    });
  }

  it("keeps each blob URL alive across a second download", async () => {
    await act(async () => {
      root.render(<PdfDownloadButton calculationId={CALC_ID} />);
    });

    await clickDownload();
    expect(revoked).toEqual([]);
    expect(document.body.querySelector("a[download]")?.getAttribute("download")).toBe(
      "SPEICHERGRENZE.pdf",
    );

    await clickDownload();
    expect(revoked).toEqual([]);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);

    await act(async () => {
      vi.advanceTimersByTime(40_000);
    });
    expect(revoked).toEqual(["blob:report-1", "blob:report-2"]);
  });

  it("does not start a download when the body is not a finished PDF", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => pdfResponse(new TextEncoder().encode("%PDF-1.7\ntruncated"))),
    );
    await act(async () => {
      root.render(<PdfDownloadButton calculationId={CALC_ID} />);
    });
    await clickDownload();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(host.querySelector("[role='alert']")?.textContent).toContain(
      "Das PDF konnte nicht erstellt werden",
    );
  });

  it("keeps the button visible but inactive while Robustheit is open", async () => {
    await act(async () => {
      root.render(<PdfDownloadButton calculationId={CALC_ID} blocked />);
    });
    const button = host.querySelector("button");
    expect(button?.textContent).toBe("PDF herunterladen");
    expect(button?.disabled).toBe(true);
    expect(host.textContent).toContain(
      "Der vollständige PDF-Bericht steht nach Abschluss der Robustheitsanalyse zum Download bereit.",
    );
    await clickDownload();
    expect(fetch).not.toHaveBeenCalled();
  });
});
