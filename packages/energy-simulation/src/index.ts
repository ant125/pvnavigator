/**
 * @energy-simulation/core — shared scenario preparation on top of the
 * single physics engine (`@pv-core/calculations`).
 *
 * Moved from apps/speicher-physik in B4 (behaviour-preserving). The app keeps
 * re-export shims at the old paths, `server-only`, the PVGIS concurrency env
 * read, progress mapping, sizing, day profiles, robustness and persistence.
 */
export * from "./scenario/prepareScenario";
export * from "./scenario/multiYearSimulation";
export * from "./scenario/householdLoadPipeline";
export * from "./scenario/toPVGISAspect";
export * from "./scenario/load/merge";
export * from "./scenario/load/heatpump";
export * from "./scenario/load/resolveHeatPumpLoadComponent";
export * from "./scenario/load/resolveEvLoadComponent";
export * from "./zeroStorageBaseline";
export * from "./evFirstLoadInvariant";

// B6: operating-year simulation (Speicherwert physics input; no economics).
export * from "./capacityCurve";
export * from "./meterLedger";
export * from "./operatingYears";
export * from "./sourceReusePolicy";
export * from "./operatingYearChunks";
