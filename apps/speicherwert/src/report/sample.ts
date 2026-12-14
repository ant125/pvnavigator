import { assertReport, type SpeicherwertReport } from "./model";
import sampleJson from "./sampleReport.json";

/**
 * Loads the labelled sample report. Imported only by the server page, so the
 * sample data is not part of a client bundle; the page passes it to the
 * client report as props. Client components must not import this module.
 */
export function loadSampleReport(): SpeicherwertReport {
  return assertReport(sampleJson);
}
