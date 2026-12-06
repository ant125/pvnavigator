import { toPVGISAspect } from "@/lib/toPVGISAspect";

/**
 * Display values for the Methodik Azimut demo.
 * Geographic azimuth may be 360° (inclusive); production `toPVGISAspect` stays unchanged.
 */
export function azimuthDemoDisplay(geographicAzimuthDeg: number): {
  geographicDeg: number;
  needleRotationDeg: number;
  pvgisAspectDeg: number;
} {
  const geographicDeg = geographicAzimuthDeg;
  const needleRotationDeg = ((geographicAzimuthDeg % 360) + 360) % 360;
  return {
    geographicDeg,
    needleRotationDeg,
    pvgisAspectDeg: toPVGISAspect(geographicAzimuthDeg),
  };
}
