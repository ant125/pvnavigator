/**
 * Identity of the household H25 series used for one calculation.
 *
 * New SPEICHERGRENZE runs use the dynamized series unless the caller passes
 * `false`. The token is stored on new `speicher-grenze-result/v2` snapshots.
 * Absence on an older snapshot means the historical undynamized series.
 * Reading a snapshot never recomputes it and never rewrites the token.
 */
export const HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED = "h25-undynamized" as const;
export const HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1 = "h25-dynamized-v1" as const;

export type HouseholdLoadPipeline =
  | typeof HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
  | typeof HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1;

/** Registry ids. Not a second stored flag. */
export const HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID = {
  [HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED]: "bdew-h25-undynamized",
  [HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1]: "bdew-h25-dynamized-v1",
} as const;

/**
 * Product default is dynamized. Only an explicit `false` keeps the legacy series.
 * This is not the snapshot reader: a missing stored field stays undynamized.
 */
export function householdLoadPipelineFromOption(
  dynamisierungApplied: boolean | undefined
): HouseholdLoadPipeline {
  return dynamisierungApplied === false
    ? HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    : HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1;
}

/** Write path. Unknown or missing tokens are rejected so a run cannot be relabelled. */
export function requireHouseholdLoadPipeline(
  value: unknown
): HouseholdLoadPipeline {
  if (
    value === HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED ||
    value === HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
  ) {
    return value;
  }
  throw new Error(
    "Completed calculation is missing a known householdLoadPipeline token."
  );
}

/**
 * Read a stored snapshot field. Absent, null, or unknown → undynamized.
 * Does not recompute physics.
 */
export function readHouseholdLoadPipeline(
  value: unknown
): HouseholdLoadPipeline {
  if (value === HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1) {
    return HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1;
  }
  return HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED;
}
