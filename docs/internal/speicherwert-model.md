# Speicherwert — internal model specification

Status: **physics input (B6) and economics engine (B8) implemented; product not implemented.**
- `packages/energy-simulation` provides the operating-year simulation and meter ledger (§8a).
- `packages/energy-economics` provides the benefit calculation (§8b).
- No persistence, app, table or route exists yet.
"Speicherwert" is the working name; the user-visible brand spelling is still open (§9).

- Owner decisions: 2026-12-13 (plan revision 2 and B5 instruction).
- Spec version: v1 (B5); B6 decisions added 2026-12-13.
- Implementation batches: B6 (meter ledger and operating years) → B7 (benchmark) → B8 (economics) → B9 (persistence) → B10+ (app).

Speicherwert answers one question: **what cumulative financial benefit does each battery size bring after 10 and 15 years, compared with the same PV system without storage?**

## 1. Scope

**In scope (v1):**
- private PV system with partial feed-in, one meter;
- the same household, heat-pump and EV inputs as SpeicherGrenze;
- nominal usable capacities 3–30 kWh;
- the electricity price scenarios in §5.

**Not in scope (v1):**
- investment, installation, maintenance, replacement and financing costs;
- NPV, IRR and payback period;
- tariff-dependent dispatch (dispatch stays price-independent);
- grid charging and dynamic tariffs.

A future PV economics product can build these on the same meter-flow contract.

## 2. Shared engine (locked)

Speicherwert uses the SpeicherGrenze scenario engine. It has no physics of its own.

| Layer | Location | Speicherwert use |
|---|---|---|
| Scenario preparation | `packages/energy-simulation` (`@energy-simulation/core`): `prepareScenario`, `runScenarioKernel`, `createStorageFirstEvAllocator` | Same PV, load, heat-pump and EV preparation as SpeicherGrenze |
| Physical kernel | `packages/pv-core` (`runPhysicalKernel`, `calculateBatterySimulation`) | Unchanged; one call per (nominal capacity, operating year) |
| Economics | planned `packages/energy-economics` (B8) | Pure post-processing of meter flows; never imports physics |

**Model details:**
- 15-minute grid, 35 040 steps per weather year, weather years 2006–2020 (N = 15);
- PVGIS PVGIS-SARAH2;
- battery spec `DEFAULT_BATTERY_SPEC`, model version `1.2.0`;
- the only overrides are capacity, the power limit and the backup reserve (§4).

Registry: `speicherwert-shared-scenario-engine-v1`.

The B4 extraction is behaviour-preserving: all 7 golden scenarios are unchanged, and `prepareScenario` + `runScenarioKernel` equal `calculateSpeicherResult(...).speicherGrenz` for every EV mode (`apps/speicher-physik/src/lib/scenarioExtractionEquivalence.test.ts`).

## 3. PV generation (locked)

- The PVGIS profile is used unchanged, with `loss=14` and crystalline Si.
- The same series is used in every operating year. **There is no separate PV degradation term.**
- **Source:** JRC, *Data sources & calculation methods*, §5.2.5 "System losses and degradation with age". The primary text was checked on 2026-12-13.
  - The 14 % value is recommended "considering the system losses and the losses due to ageing".
  - The page states about 0.5 %/a module power loss and on average about 95 % of the initial power over 20 years.
  - Registry: `pvgis-data-sources-calculation-methods`, `pv-system-loss-14-without-extra-degradation-v1`.
- **Limitation:** a constant 14 % represents a lifetime average. Early operating years are slightly underestimated and late years slightly overestimated. Disclose in Methodik (B13).

## 4. Battery ageing scenario (locked)

**One scenario:** usable capacity relative to the nominal usable capacity C:

```
s(τ) = 1 − 0.02 · τ            τ = years since commissioning
s(0) = 1.00,  s(10) = 0.80,  s(15) = 0.70
```

- 70 % at 15 years is a **linear extrapolation, not a measured or warranted value**. UI, Methodik and PDF must label it that way.
- **How the sources relate to it:**
  - `htw-berlin-stromspeicher-inspektion-2026` p. 49: many warranties promise 80 % after 10 years. This is a warranty condition.
  - `figgener-2024-nature-energy-home-storage`: field data show about 2–3 pp/a over up to 8 years.
  - The scenario is therefore at the favourable end of the measured range. Disclose this.
- **Mid-year sampling (locked):** operating year t = 1…15 uses the mean capacity of that year. For linear fade this equals the mid-year value:

```
s_t = s(t − 0.5) = 1 − 0.02 · (t − 0.5)     s_1 = 0.99,  s_10 = 0.81,  s_15 = 0.71
C_eff(C, t) = C · s_t
```

- **Power tied to nominal capacity (locked):**
  - `P(C) = resolveHybridBatteryPowerLimitKw(C)`, i.e. 2.5 kW for C ≤ 5 kWh and 5.0 kW otherwise.
  - It is passed explicitly as `maxChargePowerKw = maxDischargePowerKw = P(C)`.
  - Without the override, the kernel would derive the power from `C_eff`. Example: a 6 kWh battery at s = 0.71 has 4.26 kWh, which would drop it to 2.5 kW. That is wrong for an aged device.
- **Kernel calls:**
  - one call per (C, t) with `batterySizes: [C_eff(C, t)]` and the spec override;
  - pv-core accepts one spec per call.
- **Efficiencies, self-discharge and standby (15 W) are unchanged.** No state-of-health effect on efficiency is modelled.
- Registry: `usable-capacity-linear-100-80-70-v1`.

## 5. Electricity price (locked)

- `p_1` = the customer's gross variable tariff (Arbeitspreis incl. VAT, €/kWh). **The Grundpreis is excluded.**
- `p_t = p_1 · (1 + g)^(t − 1)`, nominal.
- `g = 0.02` is the default; 0.01 and 0.03 are shown for comparison.
- 0 % is not shown to customers. It may be used internally as a test identity.
- These are owner-set scenarios, not forecasts. Registry: `price-growth-nominal-2pct-default-v1`.

## 6. Zero-storage baseline and source-row reuse (locked)

**Baseline per weather year w** (built once, independent of t, because PV and load do not change across operating years):

| EV mode | Self-consumption without storage `SC0` | `Imp_0` | `Exp_0` |
|---|---|---|---|
| no EV, Standardladen | `Σ_i min(pv_i, load_i)` | `Σ load − SC0` | `Σ pv − SC0` |
| storage-first PV-surplus (`phaseMode` set) | `Σ_i min(pv_i, load_i) + Σ evSurplusWithoutStorage` | `Σ load + evHomeWithoutStorage − SC0` | `Σ pv − SC0` |
| **EV-first PV-surplus** (`pv-surplus`, no `phaseMode`) | **`Σ_i min(pv_i, load_i − evGridOnly_i)`** | `Σ load − SC0` (contains all of `Σ evGridOnly`) | `Σ pv − SC0` |

In the storage-first row, SC0 includes the EV's PV surplus without storage, as the kernel computes it (`selfConsumptionWithoutStorageKwh`). `evHomeWithoutStorage` is that surplus plus the EV's grid charging, so `Imp_0` contains exactly the EV grid charging. (The B5 version of this row omitted the surplus term; corrected in B6.)

The EV-first row is the corrected rule from B2 (`packages/pv-core/src/physicalKernel.ts`, `selfConsumptionExcludingGridOnly`). It applies per 15-minute step. It counts grid-only EV charging entirely as grid import, which matches the battery runs. Registry: `zero-storage-baseline-v2`.

**Version marker:**
- pv-core constant `ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY = "zero-storage-baseline/v2"`.
- It is set on `PhysicalKernelResult.zeroStorageBaselineVersion` only when `getEvGridOnlyForYear` was supplied, i.e. only for EV-first.
- SpeicherGrenze writes it as `result_snapshot.zero_storage_baseline_version`. Other EV modes carry no marker.
- `BATTERY_MODEL_VERSION` stays `1.2.0` and cannot tell the two baseline rules apart.

**Reuse rule** for a stored SpeicherGrenze row. Gate: `assessZeroStorageBaselineReuse` in `packages/energy-simulation/src/zeroStorageBaseline.ts`.

1. **EV-first** ⇔ `input.ev.enabled === true`, `chargingStrategy === "pv-surplus"` and `phaseMode` absent. This must agree with `result_snapshot.ev`: enabled, no `phaseMode`. A contradiction throws.
2. **Not EV-first:** reusable for baseline purposes. A marker on such a row throws.
3. **EV-first with `zero-storage-baseline/v2`:** reusable.
4. **EV-first without a marker:** legacy rule `Σ min(pv, load)`. The result is `recalculation-required`, so Speicherwert must ask for a new SpeicherGrenze run.
   - `created_at` is not a substitute for the marker.
   - The reason is consistency: the source report's "ohne Speicher" figures would contradict Speicherwert's baseline. Magnitude is not the reason.
5. **Unknown marker value:** throws (`ZeroStorageBaselineError`). The historical report parser marks such a row as `incompatible`.

**Source reuse policy v1 (decided in B6):** `assessSourceReuseV1` in `packages/energy-simulation/src/sourceReusePolicy.ts`, policy id `speicherwert-source-reuse/v1`. A row is reusable only if all three hold:
- `result_schema_version === "speicher-grenze-result/v3"`;
- `battery_model_version` is the current `BATTERY_MODEL_VERSION`;
- the baseline gate above passes.

Otherwise it returns `recalculation-required` with reason `result-schema-version`, `battery-model-version` or `legacy-ev-first-baseline`. Missing version columns, unknown markers and contradictory EV metadata throw. An app test guards that the pinned schema string equals `SPEICHER_GRENZE_RESULT_SCHEMA_VERSION`. The operating-year simulator does not read snapshots; this policy is a separate input check.

## 7. Meter flows and benefit (locked method)

**Indices:** nominal capacity C, operating year t = 1…15, weather year w (N = 15).

**Meter flows per (C, t, w)** come from the kernel ledger only, built by `meterLedger.ts` (B6):

```
Imp_{C,t,w} = gridToHouseholdKwh + gridToAuxiliaryKwh
Exp_{C,t,w} = gridExportKwh
```

Storage-first EV is re-simulated per effective capacity, so its EV home charging is inside these flows.

**Annual deltas.** Each future year is treated as an equally likely draw from the 15 weather years (decided in B6). Both the per-weather-year flows and their equally weighted mean are returned:

```
ΔI_t(C) = (1/N) · Σ_w (Imp_0,w − Imp_{C,t,w})     avoided grid import
ΔE_t(C) = (1/N) · Σ_w (Exp_0,w − Exp_{C,t,w})     lost feed-in, ≥ 0
```

**Annual and cumulative benefit:**

```
B_t(C) = ΔI_t(C) · p_t − ΔE_t(C) · f_t
K_10(C) = Σ_{t=1..10} B_t(C)        K_15(C) = Σ_{t=1..15} B_t(C)
```

- These values are reported per C for each g in §5.
- There is no discounting (Barwert is open, §9).
- `f_t` is the applicable feed-in remuneration. Its scope is open (§9).
- Registry: `speicherwert-cumulative-benefit-10-15-v1`.

**No double counting:**
- Conversion losses, self-discharge, the 15 W standby (131.4 kWh/a at 15 W × 8760 h) and ΔSoC are already inside `Imp_C` and `Exp_C`.
- Economics accepts only meter flows, enforced by type, and never subtracts losses again.
- Identity for tests: with `p_t = f_t = q`, the benefit equals `−q` times the net additional consumption caused by the battery: losses + auxiliary + ΔSoC + ΔEV load.

**Signs:** benefit may be negative (standby, self-discharge) or non-monotone in C (the power step at 5 → 6 kWh). It is neither clamped nor smoothed.

**Linearity:**
- Dispatch is price-independent, and PV and load are the same in every operating year.
- So `ΔI_t` and `ΔE_t` are computed once per (C, t), and all price scenarios are weighted sums of them.
- Economics never re-simulates.

## 8. Acceptance criteria for later batches

**B6 (energy-simulation, additive):**
- energy balance per (C, t, w);
- with s ≡ 1, the result reproduces the SpeicherGrenze means for every C (`Object.is`);
- an aged 6 kWh battery stays at 5.0 kW;
- `s_1`, `s_10` and `s_15` equal 0.99, 0.81 and 0.71;
- storage-first EV is re-simulated per `C_eff`;
- `ΔE ≥ 0`;
- the EV-first baseline uses `zero-storage-baseline/v2`;
- the baseline is built once and shared by all t.

**B8 (energy-economics):**
- zero prices give 0;
- the `p = f` identity holds;
- g = 0 with constant s gives `K_T = T · B_1`;
- the geometric closed form holds for g = 1/2/3 %;
- `K_15 − K_10 = Σ B_11..15`;
- negative benefit is not clamped;
- the customer scenario set is exactly {2 % default, 1 %, 3 %};
- the Grundpreis never enters `p_1`.

## 8a. Implemented operating-year simulation (B6)

`simulateOperatingYears(scenario, options)` in `packages/energy-simulation/src/operatingYears.ts`. Its input is a `PreparedScenario` from `prepareScenario`, not a stored snapshot.

| Option | Default | Rule |
|---|---|---|
| `nominalCapacitiesKwh` | 3–30 kWh, 1 kWh steps | positive, unique |
| `operatingYears` | 1–15 | integers ≥ 1, unique |
| `capacityCurve` | `usable-capacity-linear-100-80-70-v1` (mid-year) | SoH must be finite in (0, 1]; `usable-capacity-constant-100-verification` exists for parity tests only |
| `backupReserveKwh` | 0 | finite ≥ 0, fixed in kWh in every operating year |

**Per (C, t):**
- `C_eff = C · s_t`;
- power `P(C) = resolveHybridBatteryPowerLimitKw(C)`, passed as `maxChargePowerKw = maxDischargePowerKw`.

Capacities with the same `P(C)` share one kernel run per operating year: one spec per run, and each battery-year simulation is independent. That is 2 kernel runs per operating year, each over all weather years of the scenario.

**Reserve boundary (decided):**
- If `reserve / C_eff ≥ depthOfDischarge` (i.e. `C_eff ≤ reserve`), the kernel's `minSoc` reaches `maxSoc`. All remaining capacity is reserved and normal discharge is zero.
- The row carries `reserveCoversCapacity: true`. Its grid flows are the simulated ones: the 15 W standby and the PV top-up after self-discharge stay in import and export. This is not an error.
- Fixture check (3 kWh at t = 15, reserve = C_eff = 2.13 kWh):
  - discharge 0;
  - ΔI = −79.4 kWh/a and ΔE = +52.2 kWh/a;
  - these add up to the 131.4 kWh standby plus 0.27 kWh self-discharge top-up.

**Demand:** household, heat-pump and EV demand come from the scenario and are identical in every operating year (decided: no consumption growth). Storage-first EV allocation is recomputed by the kernel for each `C_eff`.

**Baseline:** taken from the first kernel run. Every later run must give a bit-identical baseline, otherwise the call throws.

**Output:** `results[]` per (C, t) holds:
- `stateOfHealth`, `effectiveCapacityKwh`, `powerLimitKw`, `reserveCoversCapacity`;
- `weatherYears[]`: meter ledger fields, `avoidedImportKwh`, `lostExportKwh`, `meterBalanceErrorKwh`;
- `mean`.

`baseline.weatherYears[]` and `baseline.mean` are returned once. The result also carries `capacityCurveId`, `batteryModelVersion` and `zeroStorageBaselineVersion`.

**Meter balance:** per (C, t, w), `pv + import = load + evHome + auxiliary + losses + ΔSoC + export`. An error above 1e-6 kWh throws; observed errors are ≤ 3e-10 kWh.

**Verification:**
- `packages/energy-simulation/tests/operatingYears.test.ts`:
  - balance for 4 EV modes;
  - reserve boundary;
  - nominal power after ageing: a 6 kWh battery at t = 15 keeps 5.0 kW, and its flows differ from the 2.5 kW default for 4.26 kWh;
  - storage-first re-allocation per `C_eff`;
  - all 15 weather years;
  - input validation.
- Parity at SoH 100 %, compared with `Object.is`:
  - against `runScenarioKernel` (package test, 4 EV modes);
  - against the `calculateSpeicherResult` payload averages (`apps/speicher-physik/src/lib/operatingYearParity.test.ts`; no EV, EV-first, storage-first).

`lostExportKwh ≥ 0` is asserted only without storage-first EV. With storage-first, the EV takes the residual after the battery, so its sign is not guaranteed by construction; it was positive in the fixtures.

## 8b. Implemented economics engine (B8)

`packages/energy-economics` (`@energy-economics/core`) is pure and synchronous.
- **No physics:** the package has no runtime dependencies; `@energy-simulation/core` is a dev dependency for the ledger integration test only. It reads the ledger through the structural type `BenefitLedger`: `results[]` with `nominalCapacityKwh`, `operatingYear`, and `mean.avoidedImportKwh` / `mean.lostExportKwh`. A B6 result is passed in directly.
- **Re-pricing:** the same ledger can be priced any number of times without a new simulation.

**Functions:**
- `importPriceForOperatingYear(tariff, g, t)`:
  - `p_t = p_1 · (1 + g)^(t − 1)`;
  - `tariff` accepts only `grossVariablePriceEurPerKwh` (finite ≥ 0);
  - any other field, e.g. a fixed charge, throws.
- `resolveFeedInTariffs(schedule, years)`:
  - an explicit list of segments `{ fromOperatingYear, toOperatingYear, eurPerKwh }`;
  - every evaluated year must be covered exactly once;
  - gaps, overlaps, negative or non-finite values throw;
  - there is no default value and no official tariff lookup.
- `calculateStorageBenefit(ledger, { importTariff, annualPriceGrowth, feedInTariff })`:
  - per capacity, yearly values for t = 1..15: `p_t`, `f_t`, ΔI, ΔE, `ΔI·p_t`, `ΔE·f_t`, `B_t` and the running sum;
  - plus `cumulativeBenefit10Eur` and `cumulativeBenefit15Eur`;
  - each capacity must have operating years 1–15 exactly once, with finite values, otherwise it throws;
  - signs are kept and nothing is clamped or rounded.
- `calculateStorageBenefitScenarios(ledger, …)`: the scenario set `PRICE_GROWTH_SCENARIOS_V1` (2 % default, 1 %, 3 %) on the same ledger.

**Out of B8:** Barwert/discount rate, purchase costs, official tariff lookup and the Solarspitzengesetz.

**Tests** (`packages/energy-economics/tests`):
- year-1 price and rejection of a fixed charge;
- annual compounding;
- scenario set;
- feed-in schedule changes and validation;
- signed ΔI/ΔE and negative benefit;
- K10/K15 against manual sums and closed forms;
- zero prices;
- ledger validation;
- on a real B6 ledger: re-pricing a deep-frozen ledger with unchanged ΔI/ΔE, the identity `p = f = q ⇒ B_t = −q·(standby + losses + ΔSoC)` (no double counting), and a reserve-covered row with negative benefit;
- a static check that the package imports nothing outside itself.

## 8c. Implemented persistence (B9, local only)

Migration `supabase/migrations/20261213120000_speicherwert_jobs.sql` (applied to the local stack only; not in production). TS layer: `packages/speicherwert-store` (`@speicherwert/store`, server-only). The PV weather codec moved verbatim to `@energy-simulation/core/pvWeather` (format constants: `@energy-simulation/core/pvWeatherFormat`); the app paths `src/lib/pvWeatherArtifact.ts` / `pvWeatherFormat.ts` re-export it.

**Tables** (schema `private`, RLS on, no policies, no grants for client roles, all FKs `ON DELETE CASCADE`):

| Table | Key | Content |
|---|---|---|
| `speicherwert_jobs` | `id`; unique (`user_id`, `source_calculation_id`, `job_input_sha256`) | owner, source calculation (FK), status `pending`/`complete`, canonical job input + SHA-256 (computed in SQL from jsonb text), frozen source copy (`source_input`, pipeline token, schema/model/baseline versions, EV-first flag, SHA-256 of the source snapshot), job model identity (`battery_model_version`, `zero_storage_baseline_version` = `zero-storage-baseline/v2`, curve id/sampling, reserve kWh, nominal capacities, operating years 1–15, weather years 2006–2020, chunk size), PV source (always `source-calculation`) + PV SHA-256 pinned at create (not null), ledger header (gzip), ledger SHA-256, validation report, timestamps |
| `speicherwert_ledger_years` | (`job_id`, `operating_year`) | one operating year of the ledger (all capacities × weather years), gzip JSON, gzip SHA-256, content SHA-256, header and PV SHA-256 it was computed with; insert-once |
| `speicherwert_pricings` | `id`; unique (`job_id`, `economics_version`, `assumptions_sha256`) | assumptions (jsonb), economics version `speicherwert-economics/v1`, ledger SHA-256, benefit result (gzip JSON) |

**Functions** (`public`, `SECURITY DEFINER`, `search_path = ''`; missing and foreign ids look identical). Errors: `PVN_SPEICHERWERT_*` (42501 for authentication/ownership, 22023 otherwise).

| Kind | Functions | EXECUTE | Owner check |
|---|---|---|---|
| Authoritative writes | `create_speicherwert_job`, `store_speicherwert_ledger_header`, `store_speicherwert_ledger_year`, `finalize_speicherwert_job`, `store_speicherwert_pricing` | `service_role` only | explicit first argument `p_user_id`; the function also requires `auth.role() = 'service_role'` (`…_SERVER_ONLY`, defence in depth), a non-null user (`…_UNAUTHENTICATED`) and `calculations.user_id` / `job.user_id = p_user_id` |
| Owner reads | `load_speicherwert_job`, `load_speicherwert_ledger`, `load_speicherwert_pricings` | `authenticated` only | `auth.uid()` |

**Trust boundary.** Browser credentials (user JWT or anon key) cannot execute any write: PostgREST returns `permission denied`. Writes happen only on a trusted server path: the server verifies the session with Supabase Auth (`auth.getUser()`), then calls the write RPC with a service-role client and that verified user id (`createSpeicherwertServerContext` / `callWrite` in `@speicherwert/store`; the user id cannot be overridden by call arguments). Reads stay on the user's session client and remain owner-scoped. The service-role key is a server-only secret; it is **not** configured for any deployed app yet (B10).

**Rules enforced in the database:**
- **Source compatibility** (policy `speicherwert-source-reuse/v1`, same order of checks as `assessSourceReuseV1`): product `speicher_grenze`; `result_schema_version` = `speicher-grenze-result/v3`; `battery_model_version` = `1.2.0`; EV-first PV-surplus requires the `zero-storage-baseline/v2` marker; unknown marker, marker on another mode, EV metadata contradicting the input, or missing versions → `PVN_SPEICHERWERT_SOURCE_INVALID`; legacy EV-first → `…_SOURCE_LEGACY_BASELINE`. A TS test checks TS/DB agreement on ten source rows.
- **Source pinning:** the job input must contain the source `input` and pipeline token exactly as stored (`…_SOURCE_CHANGED` otherwise); the copy is frozen in the job, so later edits of the source row do not change the job.
- **PV (v1):** the source calculation must have its PV profile stored (`private.calculation_pv_weather`, `speicher-grenze-pv-weather/v1`); otherwise `…_SOURCE_PV_MISSING` (checked after the source gate and the job-input checks). The job input must name `source-calculation` with exactly that SHA-256 (`…_PV_SOURCE` otherwise); it is pinned at create. There is no job-side PVGIS fetch and no caller-supplied location: the scenario coordinates are taken from the stored PV document (`locationProvenance = "source-pv-weather"`). Years carry the pinned PV SHA-256; a year with another PV or header digest is refused.
- **Idempotency and concurrency:** every write locks the job row (`FOR UPDATE`). Same content (content SHA-256) again → `unchanged`; different content for an occupied slot → `PVN_SPEICHERWERT_CONFLICT`. Create is idempotent on the job-input digest.
- **Completion:** `finalize_speicherwert_job` requires the header, exactly operating years 1–15, a validation report `speicherwert-ledger-validation/v1` with status `passed`, and a ledger digest equal to the one the database computes from the stored rows (`speicherwert-ledger-manifest/v1`: header content SHA-256 and each year's content SHA-256 in order). Re-finalizing with the same digest is a no-op.
- **Pricing:** only for complete jobs and only with the job's ledger digest; a new assumption set adds a row; the ledger is never modified.

**TS flow** (`packages/speicherwert-store/src/jobFlow.ts`; every step takes a `SpeicherwertServerContext` = session reader + trusted writer):
- `createSpeicherwertJob` → `created` / `existing` with the job, or `{ status: "recalculation-required", reason }` with reason `result-schema-version`, `battery-model-version`, `legacy-ev-first-baseline` (TS gate) or `source-pv-missing` (no stored PV readable by the owner, or the database reports it during a race). The German message asks for a new SPEICHERGRENZE calculation. Invalid sources (unknown marker, contradictory EV metadata, corrupt stored PV) throw; they are not a recalculation case.
- `runJobChunk` (reads the pinned source PV, checks checksum, coordinates and surface count; never fetches; checks battery model, full battery spec, baseline version, weather years and reserve against the code; validates the chunk before storing).
- `finalizeJob` (decodes all years, validates without physics, finalizes).
- `loadCompletedLedger` (owner read) / `priceCompletedJob` (economics only; the pricing is computed on the server and written through the trusted writer).

**Ledger validation** (`validateLedger`, no physics): parameters against the job input, coverage and order, baseline import/export arithmetic, per-row meter balance (≤ 1e-6 kWh), import split, `ΔI`/`ΔE` against the baseline, SoH from the curve, effective capacity, power class, reserve flag, and all means — bit-exact with the simulator's arithmetic.

**Payload format:** gzip of canonical JSON in insertion order; finite Float64 kept bit-exact, `-0` as `{"$f64":"-0"}`, NaN/∞ refused. The content SHA-256 (uncompressed text) is the identity for idempotency; the gzip SHA-256 is recomputed by the database.

**SpeicherGrenze side (B9 follow-up).** `POST /api/calculate` now stores the PV profile for every completed calculation that has a full 15-year capture (before: only runs with a robustness continuation). Measured with the recorded PVGIS responses: ≈ 0.48 MB gzip (1 roof) and ≈ 0.50 MB (3 roofs) per calculation, 4.2 MB uncompressed; table cap 5 MB. An encode or store failure is logged and does not withhold the report; such a calculation returns `recalculation-required` in Speicherwert. Calculations saved before this change have no stored PV unless they were storage-first EV runs.

**Prerequisites before wiring the real calculation flow (B11):**
1. **Source provenance — decided (owner, 2026-12-13); implemented locally (2026-12-14, migration `20261214120000_calculation_provenance.sql`, not deployed).**
   - *Implemented:* table `private.calculation_provenance` (format `speicher-grenze-provenance/v1`; owner, product, SQL-computed SHA-256 of `input::text` and `result_snapshot::text`, the three versions, PV format + SHA-256 or none; `issued_by` calculate/robustness). `record_calculation_provenance` (service_role) issues it only if the stored row and PV equal what the server wrote (`p_expected`), so an edit racing the server is refused. SPEICHERGRENZE `POST /api/calculate` calls it as its last write (`src/lib/calculationProvenance.ts`); a failure is logged and does not withhold the report. `create_speicherwert_job` verifies the record first (after ownership and product) against the rows it freezes (source `FOR SHARE`, PV `FOR SHARE`); TS pre-checks with `check_calculation_provenance` and maps both outcomes to `recalculation-required` (`source-provenance-missing`, `source-provenance-mismatch`). Robustness: the route writes through `merge_/finalize_…_trusted` (verify previous record → update snapshot → renew, one transaction); a missing or mismatching record is never renewed. Owner-callable writes are unchanged; any edit they make to a bound field makes the record mismatch (fail-safe). Tests: `supabase/tests/calculation_provenance.sql`, local API test in `packages/speicherwert-store`, SPEICHERGRENZE route/store unit tests.
   - *Still open:* service-role key for the SPEICHERGRENZE deployment (without it no records are written); whether to revoke the owner-callable SpeicherGrenze writes later; no end-to-end run through the SPEICHERGRENZE dev server yet.
   - *Problem (verified on the local stack):* `authenticated` may execute `record_completed_calculation` (creates a calculation row with caller-supplied `input` / `result_snapshot` / versions) and `store_calculation_pv_weather` (upsert of the PV profile), and holds column UPDATE on `calculations.input`, `result_snapshot`, `result_schema_version` and `battery_model_version`. Without provenance, the source gate (§6) and the PV pin check data a signed-in user can author.
   - *Binding:* one record per calculation binds `calculation_id` and the owner (`user_id`) to the exact `input`, `result_snapshot` and PV profile (SHA-256 of the stored PV, its format version) and the relevant versions (`input_schema_version`, `result_schema_version`, `battery_model_version`; the zero-storage baseline marker and the household-load pipeline token are covered through the snapshot). Content is bound by digests computed in SQL from the stored values, so the record cannot drift from what the database holds.
   - *Writer:* only the trusted SpeicherGrenze calculation path may create or replace the record: a private table without client grants, written by a `SECURITY DEFINER` function executable by `service_role` only, called by the server after the calculation (and its PV) were stored. Browser credentials cannot create, change or delete it.
   - *Verification:* `create_speicherwert_job` verifies the record in the same transaction and against the same rows it freezes into the job (source row `FOR SHARE`, current PV row): owner, every digest and every version must match.
   - *Failure:* a missing or mismatching record ends as `recalculation-required` (new TS/DB reason, mapped like `source-pv-missing`). Calculations saved before the record exists therefore need a new SPEICHERGRENZE run.
   - *Open design points (B11 implementation, need review):* the robustness continuation rewrites `result_snapshot` after the first save, so its trusted path must re-issue the record (otherwise valid calculations look mismatched); whether the existing owner-callable SpeicherGrenze writes stay as they are once the record exists; the SpeicherGrenze route then needs the service-role key server-side as well. This changes the SpeicherGrenze persistence path and needs its own migration, SQL tests and route tests.
2. Full storage-first EV persistence test against the local database: all chunks 3 × 5 of a storage-first source, finalize, exact round trip (the current local API test covers no-EV and EV-first end to end, and storage-first only in the source gate).
3. Combined-case timing on a Vercel Preview deployment (§9 item 8), including the PV read and database writes per chunk.

**Residual risks (not addressed in B9):**
- Source provenance (prerequisite 1 above): implemented locally, not deployed. Until it is deployed together with the SPEICHERGRENZE service-role key, an owner can author or alter their own source row and PV before a job is created. A job freezes both at create (source copy + PV SHA-256), so later edits cannot change an existing job; a later PV replacement makes its chunks fail with `PV_MISMATCH`.
- The service-role key must be provisioned as a server-only env var for the Speicherwert app (B10); not done.
- No retention/cleanup of pending jobs and pricings.

**Not in B9:** UI/route of Speicherwert, retention/cleanup of pending jobs, production rollout.

## 8d. App skeleton (B10)

`apps/speicherwert` (Next.js 16, port 3002 locally) is a session reader only: the shared `@pv-auth/session` cookie pipeline, a header with the Hub login (`next=speicherwert`) and Hub logout (`returnTo=speicherwert`), and one placeholder page stating that no calculation is available yet (`noindex`). It imports no physics, economics or persistence package and holds no service-role key. The user-visible product name is still open (§9 item 1); the page uses the descriptive term „Finanzieller Speichernutzen“. Vercel settings and environment variable names: `docs/deploy.md`.

Deployment decisions (owner, 2026-12-14): own Vercel project `speicherwert`; `speicherwert.pvnavigator.de` is the only custom domain (no separate Preview hostname); Production Branch `feat/speicherwert` until the merge to `main`. The return to the app after Hub sign-in/sign-out requires a deployed Hub build that contains the `speicherwert` alias.

## 9. Open decisions (not approved; no implementation may assume them)

Decided in B6 and removed from this list:
- reserve fixed in kWh with the boundary rule in §8a;
- weather years as equally likely draws, returning per-year flows plus mean;
- nominal axis 3–30 kWh;
- source reuse policy v1 (§6);
- fixed demand across operating years.

1. **Brand and app:**
   - ~~user-visible spelling~~ → `SPEICHERWERT` (in `branding.mdc`, 2026-12-14); relation to
     RENDITEGUIDE still open;
   - app directory `apps/speicherwert` (proposed);
   - free vs paid;
   - fate of `apps/speicher-wirtschaft`.
2. **Package name:** implemented as `packages/energy-economics` (`@energy-economics/core`), the plan's proposed name. Renaming is possible until an app depends on it.
3. **Reserve boundary in the UI:** how `reserveCoversCapacity` rows are shown to the customer.
4. **Weather spread display:** whether to show min/max or percentiles from the returned per-year flows.
5. **Barwert:** v1 shows only the undiscounted `K_10`/`K_15`. Adding a present value needs a discount rate and a source.
6. **Feed-in remuneration `f_t`:**
   - proposed v1 scope: partial feed-in, one meter;
   - automatic values only for periods published by BNetzA;
   - manual input labelled "nicht amtlich bestätigt" for commissioning ≥ 2027-01-01, until the law is published;
   - existing systems: manual tariff and end of EEG remuneration;
   - excluded: full feed-in, direct marketing, balcony PV, dynamic tariffs, separate heat-pump/EV meters.
   - No tariff source is registered yet. This needs B0 research.
7. **Solarspitzengesetz:**
   - not modelled: the 60 % feed-in cap without a smart meter, and no remuneration in negative-price quarter hours (§ 51 EEG);
   - v1 disclosure vs modelling it. Modelling would be a physics change.
8. **Compute strategy (owner decision 2026-12-13: provisional):**
   - storage-first cases (incl. combined): 3 chunks of 5 operating years;
   - this is **provisional until a combined-case Vercel Preview measurement**, which must happen before the user flow is wired (B10/B11);
   - all other cases measured 5–7 s locally;
   - PV is fetched once and never per chunk;
   - merge with `mergeOperatingYearResults` (`packages/energy-simulation/src/operatingYearChunks.ts`), which is verified exact;
   - details and timings: `research/speicherwert-benchmark/REPORT.md`;
   - still to confirm in a production-like environment;
   - approximations only with a documented error against the exact method.
9. **Persistence (implemented locally in B9, §8c):**
   - decided (owner, 2026-12-13): v1 requires the PV profile stored with the source calculation, otherwise recalculation-required; no job-side PVGIS fetch, no caller coordinates; new SpeicherGrenze calculations store their PV; authoritative writes only on a trusted server path (service role + session-verified user id); `@speicherwert/store` stays a package; per-weather-year flows are stored (ledger years);
   - still open: retention of pending/abandoned jobs and of pricings; implementation of the source provenance record (§8c, B11 prerequisite 1; mechanism decided).
10. **Capacity axis display:**
    - whether to also highlight the technical size;
    - behaviour when the planning size is above 30 kWh.
    - The simulated axis is decided: 3–30 kWh nominal.

**Not modelled in v1 (disclose):**
- the heat pump is not weather-coupled;
- 2006–2020 climate;
- PVGIS v5.2/SARAH2;
- a single import tariff for heat pump and EV;
- the 15 W standby is a model value.

## 10. Registry ids (`packages/pv-methodology/src/registry.ts`)

| Id | Category | Content |
|---|---|---|
| `speicherwert-shared-scenario-engine-v1` | battery_simulation | §2 |
| `pv-system-loss-14-without-extra-degradation-v1` | battery_simulation | §3 (with `pvgis-data-sources-calculation-methods`) |
| `usable-capacity-linear-100-80-70-v1` | battery_simulation | §4 (with `htw-berlin-stromspeicher-inspektion-2026`, `figgener-2024-nature-energy-home-storage`) |
| `zero-storage-baseline-v2` | battery_simulation | §6 |
| `speicherwert-backup-reserve-fixed-kwh-v1` | battery_simulation | §8a reserve boundary |
| `speicherwert-weather-years-equal-weight-v1` | battery_simulation | §7 annual deltas, §8a output |
| `price-growth-nominal-2pct-default-v1` | economics | §5 |
| `speicherwert-cumulative-benefit-10-15-v1` | economics | §7 |

**Presentation:**
- These entries are not shown on `/methodik` or in the PDF: the public sections are composed by explicit id in `publicPresentation.ts`.
- Public wording follows in B13 and the PDF in B14.

**Not used for Speicherwert:**
- the unsourced `ECONOMIC_PARAMS` and `PRICE_GROWTH_SCENARIOS` (0/3/6 %);
- `cycleLife80Pct`, `calendarLifeYears`;
- the `packages/pv-core` `multiYear.ts` NPV placeholder.
