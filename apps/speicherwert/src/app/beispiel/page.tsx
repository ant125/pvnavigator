import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReportTitle } from "@/report/ReportTitle";
import { loadSampleReport } from "@/report/sample";
import { isSampleReportEnabled } from "@/report/sampleRoute";
import { SpeicherwertReport } from "@/report/SpeicherwertReport";

export const metadata: Metadata = {
  title: "Beispielbericht | SPEICHERWERT",
  robots: { index: false, follow: false },
};

/** Evaluated per request, so the gate follows the runtime environment. */
export const dynamic = "force-dynamic";

/**
 * Results page with the labelled sample report, for local review only (see
 * isSampleReportEnabled). Not connected to a calculation: the data is the
 * static sample in src/report/sampleReport.json. No page links here.
 */
export default function BeispielPage() {
  if (!isSampleReportEnabled()) notFound();
  const report = loadSampleReport();
  return (
    <div className="min-w-0 px-layout-gap pb-3 pt-5 sm:pt-7">
      <div className="mb-title-section-gap flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 sm:mb-6">
        <ReportTitle />
        <p className="flex items-center gap-2" role="status">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
          <span className="text-base font-semibold leading-[1.45] text-ink">Beispieldaten</span>
        </p>
      </div>
      <SpeicherwertReport report={report} />
    </div>
  );
}
