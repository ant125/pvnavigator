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
- battery spec `DEFAULT_BATTERY_SPEC`, model version `1.3.1` (automatic backup-reserve maintenance since 1.3.0, corrected normal charging boundary in 1.3.1; `speicher-physics-model.md`, „Automatische Reservenerhaltung“ and „Ladegrenze der Normalladung (Modell 1.3.1)“);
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
| **EV-first PV-surplus** (`pv-surplus`, no `phaseMode`) | **`Σ_i min(pv_i, load0_i − evGridOnly0_i)`** | `Σ load0 − SC0` (contains all of `Σ evGridOnly0`) | `Σ pv − SC0` |

In the storage-first row, SC0 includes the EV's PV surplus without storage, as the kernel computes it (`selfConsumptionWithoutStorageKwh`). `evHomeWithoutStorage` is that surplus plus the EV's grid charging, so `Imp_0` contains exactly the EV grid charging. (The B5 version of this row omitted the surplus term; corrected in B6.)

The EV-first row is the corrected rule from B2 (`packages/pv-core/src/physicalKernel.ts`, `selfConsumptionExcludingGridOnly`). It applies per 15-minute step. It counts grid-only EV charging entirely as grid import, which matches the battery runs. `load0` and `evGridOnly0` come from the EV plan without a battery system: 0 W auxiliary demand, no PV reserved for it (v3, 2027-01). The battery rows use the plan that reserves the auxiliary power of their specification (15 W). `load0` can therefore differ slightly from the battery rows' `load`. Registry: `zero-storage-baseline-v3` (formerly `-v2`, which used the battery runs' plan).

**Version marker:**
- pv-core constants `ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY = "zero-storage-baseline/v3"` (current) and `ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY = "zero-storage-baseline/v2"` (former).
- The marker is set on `PhysicalKernelResult.zeroStorageBaselineVersion` only for EV-first: v3 when `getEvFirstWithoutStorageForYear` was supplied (every production run), v2 when only `getEvGridOnlyForYear` was.
- Jobs record v3 for EV-first sources. All other jobs keep the recorded value v2: their baseline is unchanged, and so are their input digest and the reuse of completed evaluations.
- SpeicherGrenze writes it as `result_snapshot.zero_storage_baseline_version`. Other EV modes carry no marker.
- `BATTERY_MODEL_VERSION` (1.2.0 when this rule was introduced; now 1.3.1) cannot tell the two baseline rules apart.

**Reuse rule** for a stored SpeicherGrenze row. Gate: `assessZeroStorageBaselineReuse` in `packages/energy-simulation/src/zeroStorageBaseline.ts`.

1. **EV-first** ⇔ `input.ev.enabled === true`, `chargingStrategy === "pv-surplus"` and `phaseMode` absent. This must agree with `result_snapshot.ev`: enabled, no `phaseMode`. A contradiction throws.
2. **Not EV-first:** reusable for baseline purposes. A marker on such a row throws.
3. **EV-first with `zero-storage-baseline/v3`:** reusable. The snapshot must carry `speicherGrenz.averageLoadWithoutStorageKwhAnnual` as a finite number above 0 (`requireZeroStorageBaselineLoadKwh`); otherwise the source is invalid and throws. The load of the battery runs is never used in its place.
4. **EV-first with v2 or without a marker:** older baseline rule (v2: EV plan with 15 W reserved; no marker: `Σ min(pv, load)`). The result is `recalculation-required`, so Speicherwert must ask for a new SpeicherGrenze run.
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

**Reserve maintenance (model ≥ 1.3.0).** `Imp_{C,t,w}` is the total purchased electricity: household + auxiliary + grid energy that restores the backup reserve after self-discharge (`gridToReserveKwh`, ledger row and mean; validator: import = household + auxiliary + reserve for ledgers ≥ 1.3.0, field absent for older ones). It is priced like any other purchase (`p_t`). It is not household consumption and not PV self-consumption. The reserve stays fixed in absolute kWh over the ageing years; the benefit remains avoided import cost minus lost feed-in, with no monetary value for emergency power. Effect on a 2 kWh reserve: tens of Wh per year (offline check, fixtures of `research/battery-model-validation/common.ts`: B household-only, D EV Standardladen, E EV PV-Überschuss with storage-first allocation; see the final validation report). The report states for ≥ 1.3.0 ledgers with a reserve that this grid energy is inside the import and priced like any purchase (`source.reserveMaintenance`, set by `buildReport` from the ledger). A 1.2.0 source gets the reason-specific text `RECALCULATION_REQUIRED_BATTERY_MODEL_MESSAGE` (older battery model, route via „Eingaben bearbeiten“, saved as a new calculation, old report unchanged).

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
- the EV-first baseline uses `zero-storage-baseline/v3`;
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

## 8c. Implemented persistence (B9; in production since 2026-12-15)

Migration `supabase/migrations/20261213120000_speicherwert_jobs.sql` (applied to production on 2026-12-15, B11 rollout step 1, `docs/deploy.md`). TS layer: `packages/speicherwert-store` (`@speicherwert/store`, server-only). The PV weather codec moved verbatim to `@energy-simulation/core/pvWeather` (format constants: `@energy-simulation/core/pvWeatherFormat`); the app paths `src/lib/pvWeatherArtifact.ts` / `pvWeatherFormat.ts` re-export it.

**Tables** (schema `private`, RLS on, no policies, no grants for client roles, all FKs `ON DELETE CASCADE`):

| Table | Key | Content |
|---|---|---|
| `speicherwert_jobs` | `id`; unique (`user_id`, `source_calculation_id`, `job_input_sha256`) | owner, source calculation (FK), status `pending`/`complete`, canonical job input + SHA-256 (computed in SQL from jsonb text), frozen source copy (`source_input`, pipeline token, schema/model/baseline versions, EV-first flag, SHA-256 of the source snapshot), job model identity (`battery_model_version`, `zero_storage_baseline_version` = `zero-storage-baseline/v2`, curve id/sampling, reserve kWh, nominal capacities, operating years 1–15, weather years 2006–2020, chunk size), PV source (always `source-calculation`) + PV SHA-256 pinned at create (not null), ledger header (gzip), ledger SHA-256, validation report, timestamps |
| `speicherwert_ledger_years` | (`job_id`, `operating_year`) | one operating year of the ledger (all capacities × weather years), gzip JSON, gzip SHA-256, content SHA-256, header and PV SHA-256 it was computed with; insert-once |
| `speicherwert_pricings` | `id`; unique (`job_id`, `economics_version`, `assumptions_sha256`) | assumptions (jsonb), economics version `speicherwert-economics/v1`, ledger SHA-256, benefit result (gzip JSON) |

**Functions** (`public`, `SECURITY DEFINER`, `search_path = ''`; missing and foreign ids look identical). Errors: `PVN_SPEICHERWERT_*` (42501 for authentication/ownership, 22023 otherwise).

| Kind | Functions | EXECUTE | Owner check |
|---|---|---|---|
| Authoritative writes | `create_speicherwert_job`, `acquire_speicherwert_block` / `renew_speicherwert_block` / `release_speicherwert_block` (B11, migration `20261215120000`), `store_speicherwert_ledger_header`, `store_speicherwert_ledger_year`, `finalize_speicherwert_job`, `store_speicherwert_pricing` | `service_role` only | explicit first argument `p_user_id`; the function also requires `auth.role() = 'service_role'` (`…_SERVER_ONLY`, defence in depth), a non-null user (`…_UNAUTHENTICATED`) and `calculations.user_id` / `job.user_id = p_user_id` |
| Owner reads | `load_speicherwert_job`, `load_speicherwert_ledger`, `load_speicherwert_pricings` | `authenticated` only | `auth.uid()` |

**Trust boundary.** Browser credentials (user JWT or anon key) cannot execute any write: PostgREST returns `permission denied`. Writes happen only on a trusted server path: the server verifies the session with Supabase Auth (`auth.getUser()`), then calls the write RPC with a service-role client and that verified user id (`createSpeicherwertServerContext` / `callWrite` in `@speicherwert/store`; the user id cannot be overridden by call arguments). Reads stay on the user's session client and remain owner-scoped. The service-role key is a server-only secret; it is **not** configured for any deployed app yet (B10).

**Rules enforced in the database:**
- **Source compatibility** (policy `speicherwert-source-reuse/v1`, same order of checks as `assessSourceReuseV1`): product `speicher_grenze`; `result_schema_version` = `speicher-grenze-result/v3`; `battery_model_version` = the current model version (`1.3.1`; sources saved with `1.2.0`, or with the unreleased `1.3.0` in local test data, are not reusable since migration `20261226120000`); EV-first PV-surplus requires the `zero-storage-baseline/v3` marker since migration `20270101120000` (prepared, not applied to production; before it: v2); unknown marker, marker on another mode, EV metadata contradicting the input, or missing versions → `PVN_SPEICHERWERT_SOURCE_INVALID`; EV-first with v2 or no marker → `…_SOURCE_LEGACY_BASELINE`. A v3 source without a finite load above 0 kWh for the case without storage is `…_SOURCE_INVALID`. A TS test checks TS/DB agreement on every row of its source fixture.
- **Source pinning:** the job input must contain the source `input` and pipeline token exactly as stored (`…_SOURCE_CHANGED` otherwise); the copy is frozen in the job, so later edits of the source row do not change the job.
- **PV (v1):** the source calculation must have its PV profile stored (`private.calculation_pv_weather`, `speicher-grenze-pv-weather/v1`); otherwise `…_SOURCE_PV_MISSING` (checked after the source gate and the job-input checks). The job input must name `source-calculation` with exactly that SHA-256 (`…_PV_SOURCE` otherwise); it is pinned at create. There is no job-side PVGIS fetch and no caller-supplied location: the scenario coordinates are taken from the stored PV document (`locationProvenance = "source-pv-weather"`). Years carry the pinned PV SHA-256; a year with another PV or header digest is refused.
- **Idempotency and concurrency:** every write locks the job row (`FOR UPDATE`). Same content (content SHA-256) again → `unchanged`; different content for an occupied slot → `PVN_SPEICHERWERT_CONFLICT`. Create is idempotent on the job-input digest.
- **Build pin (B11):** the job input carries `simulation.buildId` (pattern `^[A-Za-z0-9][A-Za-z0-9._:+/-]{0,199}$`, required by create), so the build is part of the job digest; it is also stored in `simulation_build_id`. Block leases, header/year writes and finalization of a **pending** job require the same build id, otherwise `PVN_SPEICHERWERT_BUILD_CHANGED` before anything is written. Jobs without a build id (created before the migration) can never be continued. Completed jobs are not checked (re-finalize, load, pricing).
- **Completed reuse across builds (B11, migration `20261215130000`):** `job_reuse_sha256` = SHA-256 of the job input without `simulation.buildId` (computed in SQL). After all source, provenance and PV checks, `create_speicherwert_job` returns an existing **complete** job of the same owner and source calculation when `job_reuse_sha256`, EV-first flag, zero-storage baseline version, battery model version and PV SHA-256 all match (oldest completion first; `reused_completed: true`, `created: false`). The reuse digest covers the frozen source input and pipeline token, battery spec, capacity curve id and sampling, reserve, nominal capacities, operating and weather years and block size, so any change there creates a new job. Pending jobs are never reused across builds; an edited source fails the provenance check before reuse is considered.
- **Block lease (B11):** `acquire_speicherwert_block(user, job, build, token, seconds 1–900)` hands out the first operating-year window (`chunk_operating_years` wide, in order) that is not fully stored and records token, window and expiry (`clock_timestamp()`); answers `acquired` (with `taken_over` when an expired lease of another token was replaced), `busy` (another token holds an unexpired lease; with the remaining seconds), `all-years-present` or `complete`. Header and year writes require the current lease token (`PVN_SPEICHERWERT_LEASE_LOST`), a year inside the leased window (`PVN_SPEICHERWERT_LEASE_YEAR`) and, since `20261215130000`, an **unexpired** lease on the database clock (`clock_timestamp()`, checked under the job row lock in the write transaction; `PVN_SPEICHERWERT_LEASE_EXPIRED`). This is the fence: whatever the holder's event loop does, it can only write while its lease is valid, and a second worker can take over only after expiry, so the two never write in the same period. `renew_…` extends the lease, also after expiry as long as no other token has taken over (a lost lease → `LEASE_LOST`); `release_…` clears it only for its token; finalize clears it. The token is never returned to clients; the job summary shows only the leased window and expiry.
- **Completion:** `finalize_speicherwert_job` requires the header, exactly operating years 1–15, a validation report `speicherwert-ledger-validation/v1` with status `passed`, and a ledger digest equal to the one the database computes from the stored rows (`speicherwert-ledger-manifest/v1`: header content SHA-256 and each year's content SHA-256 in order). Re-finalizing with the same digest is a no-op.
- **Pricing:** only for complete jobs and only with the job's ledger digest; a new assumption set adds a row; the ledger is never modified.

**TS flow** (`packages/speicherwert-store/src/jobFlow.ts`; every step takes a `SpeicherwertServerContext` = session reader + trusted writer):
- `createSpeicherwertJob` → `created` / `existing` with the job of the **current simulation build**, or an existing complete job of an earlier build with identical reuse digest (`reusedCompleted: true`; the next block call answers `complete`, repricing works at once), or `{ status: "recalculation-required", reason }` with reason `result-schema-version`, `battery-model-version`, `legacy-ev-first-baseline` (TS gate) or `source-pv-missing` (no stored PV readable by the owner, or the database reports it during a race). The German message asks for a new SPEICHERGRENZE calculation. Invalid sources (unknown marker, contradictory EV metadata, corrupt stored PV) throw; they are not a recalculation case.
- `runNextJobBlock` (B11; replaces the former `runJobChunk` with caller-chosen windows): one block per call. Completed job → `complete` (any build). Pending job of another build → `restart-required` (reason `simulation-build-changed`, message „Die Berechnung wurde mit einer früheren Version gestartet. Bitte starten Sie sie erneut.“) before any lease or write. Then the per-instance slot (one heavy simulation per server process, `processHeavySimulationSlot`, shared via `globalThis`) → `busy` / `instance-busy`; then the database lease → `busy` / `job-block-active` (both with `retryAfterSeconds` ≤ 10). With the lease it reads the pinned source PV (checksum, coordinates, surface count; never fetches), checks battery model, battery spec, baseline version, weather years and reserve against the code, simulates and validates the leased window, stores it, and after the last block finalizes in the same request (`complete`, `finalized: true`); otherwise `block-stored`. The lease (60 s) is renewed every 15 s, measured from when the previous renewal (or acquire) was *sent*, checked after each kernel run (`onProgress`) and before each write; it is released in `finally`, and the slot always. A lost (taken over) or expired lease ends as `busy` (`job-block-active`) without a write; the database fence (above) refuses any late write. Lease options are validated (1–900 s; renewal interval shorter than the lease, else `PVN_SPEICHERWERT_LEASE`).
- `finalizeJob` (decodes all years, validates without physics, finalizes; sends the build id, which the database checks only for pending jobs).
- Build id: `resolveSimulationBuildId` — on Vercel `vercel:<VERCEL_DEPLOYMENT_ID>:node-<version>-<arch>` (each deployment is its own build, also for the same commit); elsewhere `local:<SPEICHERWERT_SIMULATION_BUILD_ID>:node-<version>-<arch>`; missing → explicit error, no fallback. The context may also carry it explicitly (`simulationBuildId`). Reading and repricing never need it.
- Cross-build comparison: `compareAcrossBuilds` checks structure exactly (keys, array lengths, types, non-numeric values, and axis/input numbers: years, nominal/effective/usable capacity, reserve, SoH, power limit, prices per kWh, growth rates) and, separately, computed `…Kwh` / `…Eur` values with absolute tolerances `CROSS_BUILD_TOLERANCE` = 1e-6 kWh / 1e-6 EUR. Within one build, persisted retries stay exact (content SHA-256, insert-once).
- Readiness: `checkSpeicherwertReadiness({ serviceClient, env })` (`src/readiness.ts`) → `{ ready, problems, buildIdSource, simulationBuildId }`. Problems: `build-id-unavailable`, `service-role-key-missing` (presence only, the key is never read out), `database-schema-missing` / `database-schema-outdated` (probe `speicherwert_server_readiness()`, `service_role` only, expects `speicherwert-server/3` and `sourceBatteryModelVersion` = the build's `BATTERY_MODEL_VERSION` (1.3.1) = migrations `20261213120000`, `20261214120000`, `20261215120000`, `20261215130000`, `20261226120000`; `/2` is the schema before the battery model 1.3.0 migration), `service-role-rejected` (the client is not service role), `database-unreachable`. The calculation flow must not be enabled unless `ready` is true and, on Vercel, `buildIdSource` is `vercel` (rollout gate, item 6).
- `loadCompletedLedger` (owner read) / `priceCompletedJob` (economics only; the pricing is computed on the server and written through the trusted writer). A completed EV-first job with an older baseline rule is refused with `PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE` (`repricingRecalculationReason`; `store_speicherwert_pricing` applies the same rule since migration `20270101120000`). Its stored evaluations remain readable, and the page offers a new SPEICHERGRENZE calculation instead of the price form.
- Readiness names a missing migration `20270101120000` in `limitations` (`ev-first-baseline-migration-missing`); `ready` is not affected. `createSpeicherwertJob` then refuses only EV-first sources (`EV_FIRST_UNAVAILABLE`, HTTP 503).

**Ledger validation** (`validateLedger`, no physics): parameters against the job input, coverage and order, baseline import/export arithmetic, per-row meter balance (≤ 1e-6 kWh), import split, `ΔI`/`ΔE` against the baseline, SoH from the curve, effective capacity, power class, reserve flag, and all means — bit-exact with the simulator's arithmetic. For baseline v3 (EV-first) the case without storage has its own load; it must be above 0, contain no separate EV energy, and may differ from the load of the battery rows only as far as the EV energy balance allows. Household, heat pump and trips are the same, and the car's battery ends each year where it started, so home plus workplace charging equals the driving demand `D` in both cases. Hence `|load0 − load| ≤ min(W, D)` with the declared workplace energy `W`, plus the EV solver's closure tolerance (`evFirstLoadDifferenceLimitKwh`, `packages/energy-simulation/src/evFirstLoadInvariant.ts`). Without workplace charging the annual loads are equal.

**Payload format:** gzip of canonical JSON in insertion order; finite Float64 kept bit-exact, `-0` as `{"$f64":"-0"}`, NaN/∞ refused. The content SHA-256 (uncompressed text) is the identity for idempotency; the gzip SHA-256 is recomputed by the database.

**SpeicherGrenze side (B9 follow-up).** `POST /api/calculate` now stores the PV profile for every completed calculation that has a full 15-year capture (before: only runs with a robustness continuation). Measured with the recorded PVGIS responses: ≈ 0.48 MB gzip (1 roof) and ≈ 0.50 MB (3 roofs) per calculation, 4.2 MB uncompressed; table cap 5 MB. An encode or store failure is logged and does not withhold the report; such a calculation returns `recalculation-required` in Speicherwert. Calculations saved before this change have no stored PV unless they were storage-first EV runs.

**Prerequisites before wiring the real calculation flow (B11):**
1. **Source provenance — decided (owner, 2026-12-13); implemented (2026-12-14, migration `20261214120000_calculation_provenance.sql`); in production since 2026-12-15.**
   - *Implemented:* table `private.calculation_provenance` (format `speicher-grenze-provenance/v1`; owner, product, SQL-computed SHA-256 of `input::text` and `result_snapshot::text`, the three versions, PV format + SHA-256 or none; `issued_by` calculate/robustness). `record_calculation_provenance` (service_role) issues it only if the stored row and PV equal what the server wrote (`p_expected`), so an edit racing the server is refused. SPEICHERGRENZE `POST /api/calculate` calls it as its last write (`src/lib/calculationProvenance.ts`); a failure is logged and does not withhold the report. `create_speicherwert_job` verifies the record first (after ownership and product) against the rows it freezes (source `FOR SHARE`, PV `FOR SHARE`); TS pre-checks with `check_calculation_provenance` and maps both outcomes to `recalculation-required` (`source-provenance-missing`, `source-provenance-mismatch`). Robustness: the route writes through `merge_/finalize_…_trusted` (verify previous record → update snapshot → renew, one transaction); a missing or mismatching record is never renewed. Owner-callable writes are unchanged; any edit they make to a bound field makes the record mismatch (fail-safe). Tests: `supabase/tests/calculation_provenance.sql`, local API test in `packages/speicherwert-store`, SPEICHERGRENZE route/store unit tests.
   - *Done (2026-12-15/16):* service-role key set on the SPEICHERGRENZE deployment; the first production calculation after the deploy got a provenance record assessed `valid` (`docs/deploy.md`, B11 rollout step 3).
   - *Still open:* whether to revoke the owner-callable SpeicherGrenze writes later.
   - *Problem (verified on the local stack):* `authenticated` may execute `record_completed_calculation` (creates a calculation row with caller-supplied `input` / `result_snapshot` / versions) and `store_calculation_pv_weather` (upsert of the PV profile), and holds column UPDATE on `calculations.input`, `result_snapshot`, `result_schema_version` and `battery_model_version`. Without provenance, the source gate (§6) and the PV pin check data a signed-in user can author.
   - *Binding:* one record per calculation binds `calculation_id` and the owner (`user_id`) to the exact `input`, `result_snapshot` and PV profile (SHA-256 of the stored PV, its format version) and the relevant versions (`input_schema_version`, `result_schema_version`, `battery_model_version`; the zero-storage baseline marker and the household-load pipeline token are covered through the snapshot). Content is bound by digests computed in SQL from the stored values, so the record cannot drift from what the database holds.
   - *Writer:* only the trusted SpeicherGrenze calculation path may create or replace the record: a private table without client grants, written by a `SECURITY DEFINER` function executable by `service_role` only, called by the server after the calculation (and its PV) were stored. Browser credentials cannot create, change or delete it.
   - *Verification:* `create_speicherwert_job` verifies the record in the same transaction and against the same rows it freezes into the job (source row `FOR SHARE`, current PV row): owner, every digest and every version must match.
   - *Failure:* a missing or mismatching record ends as `recalculation-required` (new TS/DB reason, mapped like `source-pv-missing`). Calculations saved before the record exists therefore need a new SPEICHERGRENZE run.
   - *Open design points (B11 implementation, need review):* the robustness continuation rewrites `result_snapshot` after the first save, so its trusted path must re-issue the record (otherwise valid calculations look mismatched); whether the existing owner-callable SpeicherGrenze writes stay as they are once the record exists; the SpeicherGrenze route then needs the service-role key server-side as well. This changes the SpeicherGrenze persistence path and needs its own migration, SQL tests and route tests.
2. Full storage-first EV persistence test against the local database: all chunks 3 × 5 of a storage-first source, finalize, exact round trip. *Done locally (2026-12-14/15, scratch E2E script, not in the repo):* B7 combined case through the real SPEICHERGRENZE route with provenance, then `@speicherwert/store` against local Supabase; 50/50 checks (pins per chunk, identical retry `unchanged` with untouched rows, incomplete job refuses finalize/load/pricing, exact round trip against one uninterrupted run, repeated finalize leaves the job row unchanged, pricing/repricing without physics). Chunks ≈ 40 s each locally (direct source run).
3. Combined-case timing on a Vercel Preview deployment (§9 item 8). **Accepted by the owner (2026-12-15).** *Measured (2026-12-15):* benchmark branch `bench/speicherwert-vercel-chunk` (not for merge; DB-free, fixture-based, Preview-only endpoint). Local replay of the same production build on Node 24.24.0 (M1): 27–29 s per five-year block, peak RSS < 1 GB. Vercel Preview (2026-12-15; Hobby, Fluid, `iad1`, 1 vCPU Xeon 2.9 GHz, 2 GiB cgroup, Node 24.22.3): years 1–5: 49.5–51.5 s (4 calls, two of them first calls on a new instance), years 11–15: 52.2–53.1 s (4 calls, warm instance); peak RSS ≤ 806 MiB of 2 GiB; validation passed on every call; hashes stable per block on Vercel (`0e44bd3b…`, `5011fe8a…`) and different from the local production build. Vercel vs local production ledger (years 1–5): no structural or header difference; 22,840 of 35,445 values differ (median 20 ULP), max 6.9e-11 kWh per weather-year flow, 5.2e-11 kWh in the means, Σ B over years 1–5 ≤ 4.0e-11 €. **Both blocks meet the 180 s target (≤ 30 %).** Database reads/writes per chunk and concurrent chunks on one Fluid instance were not part of this benchmark.
4. **Simulation build pinning — decided (owner, 2026-12-15); implemented (2026-12-15, migration `20261215120000_speicherwert_build_pin_and_block_lease.sql`); in production since 2026-12-15.**
   - *Finding:* the same commit and fixture on Node 24.24.0 give different ledger bytes in the Next.js production build (Turbopack) and in a direct source run (vite-node/vitest): 1,345 of 35,445 values of operating years 1–5 differ, median 1 ULP, max 3.6e-12 kWh, Σ B over years 1–5 ≤ 4.5e-13 €; no structural difference. Each pipeline is deterministic across runs. Root cause open (not minification, not `NODE_ENV`).
   - *Decision:* an unfinished job is pinned to the simulation build ID it was created with. **Refined (owner, 2026-12-15):** a completed job is reused across deployment builds when the verified source, calculation inputs and relevant model versions match (implemented: Rules, "Completed reuse"); only unfinished jobs require the same build. If the running build differs, a block (and finalize) returns `restart-required` and writes nothing; starting again on the same verified source creates the job of the current build, or resumes it if it exists. Completed jobs are not affected: repricing reads only the stored ledger and runs no physics.
   - *Comparisons (owner, 2026-12-15):* exact within one build (persisted retries: content SHA-256, insert-once). Across build pipelines: absolute tolerances 1e-6 kWh and 1e-6 EUR; structure checked separately and exactly.
   - *Implemented:* build ID definition and job-input/column storage, database checks and TS result as described above (Rules, TS flow). A different build id gives a different `job_input_sha256`, so a restart does not collide with the create-idempotency key. Applied to the captured Vercel vs local production ledger (years 1–5), `compareAcrossBuilds` reports identical structure, 22,840 of 30,332 computed kWh values different, max 6.9e-11 kWh, no violation (local Next vs vite-node: 1,345, max 3.6e-12 kWh).
   - *Verified on a Vercel Preview (2026-12-15):* `VERCEL_DEPLOYMENT_ID` is present at function runtime; `resolveSimulationBuildId` gave `vercel:dpl_2gbzW76UGwSEUoziwCj7xp3zfL6H:node-v24.24.0-x64`, matching the deployment id from the Vercel API (`docs/deploy.md`, worker Preview check). *Not verified:* the same on the Production deployment (rollout step 4). Pending jobs of an earlier build stay in the database (no cleanup yet, see residual risks). For `next dev` or local production runs, `SPEICHERWERT_SIMULATION_BUILD_ID` must change whenever the code or build changes; this is an operator rule, not enforced.
5. **Block orchestration — requested (owner, 2026-12-15); implemented (same migration); in production since 2026-12-15.**
   - Three five-year blocks run strictly in order (the database hands out the first missing window); one active block per job across tabs and server instances (database lease); one heavy simulation per server instance (process slot). Both refusals are a retryable `busy` result; the client retries after `retryAfterSeconds`.
   - Interrupted request: an in-process failure releases lease and slot at once; a killed request blocks the job only until its lease expires (≤ 60 s), then the next call takes over and recomputes the window; years stored before the interruption must be reproduced exactly (`unchanged`).
   - *Lease renewal under real CPU load (measured 2026-12-15, M1, Node 25.2.1, vite-node):* B7 combined case (storage-first EV + heat pump + 3 roofs, 28 capacities), operating years 1–5, real `runNextJobBlock` against an in-memory lease stub: block 38.2 s; gaps between progress hooks 1.1–6.3 s (renewal can only run there, the kernel runs synchronously); renewals at 16.0 s and 31.9 s with ≈ 44 s of the 60 s lease left; longest gap between renewals 16 s. On Vercel (≈ 1.8× slower, prerequisite 3) the hook gap would be ≈ 11 s. *Finding:* renewal beyond the lease is unlikely, but not excluded (a single kernel run, GC pause or a slow database answer longer than ≈ 45 s). *Design change (migration `20261215130000`):* writes require an unexpired lease on the database clock (fence, Rules above); renewal after expiry is allowed only while nobody took over. A delayed holder therefore either renews and continues, or, after a takeover, gets `busy` and writes nothing.
   - *Tested against local Supabase (2026-12-15):* `supabase/tests/speicherwert_jobs.sql` (lease, sequence, busy, expiry and takeover, expired-holder write → `LEASE_EXPIRED`, old token after takeover → `LEASE_LOST`, build pin, legacy job without build id, completed reuse and its negative cases, readiness probe, privileges) and `packages/speicherwert-store/tests/localSupabase.test.ts` (24 tests: build change → `restart-required` with unchanged job row; restart creates/resumes the job of the current build; duplicate concurrent requests → one `block-stored`, one `busy`; instance busy before any database write; in-process failure, killed request and partial store recovered; lease renewal keeps a long block from being taken over; expired holder delayed past its lease cannot write after takeover (no `store_*` call), while a delayed holder without takeover re-validates and stores; completed reuse by another build (→ `complete`, repricing) and no reuse for changed capacities, block size, battery spec or capacity curve, unsupported battery model version refused, unfinished job not reused; readiness (service role ready, user/anon rejected, missing build id and key); exact round trip; repricing of a completed job by another build).
   - *Not covered:* the Speicherwert route and UI (polling, retry, display of the restart message), database time per block in production, and Fluid concurrency behaviour on Vercel (the slot is per process).
6. **Rollout gate — before the real calculation flow is enabled (done 2026-12-15/16, each step approved separately; status in `docs/deploy.md`, B11 rollout):**
   1. Apply the four migrations to production in order: `20261213120000`, `20261214120000`, `20261215120000`, `20261215130000` (`supabase/README.md`). They only add objects and replace Speicherwert/provenance functions; no client code calls the replaced signatures yet.
   2. Set `SUPABASE_SERVICE_ROLE_KEY` (server-only, Sensitive) on the `speicher-physik` and `speicherwert` Vercel projects (`docs/deploy.md`).
   3. Deploy SPEICHERGRENZE with provenance writing; check that a new calculation gets a provenance record (no `Calculation provenance not recorded` log).
   4. Deploy `speicherwert` (route still disabled). Run the readiness check on that deployment: `ready: true`, `buildIdSource: "vercel"`, and the build id contains the deployment id shown in Vercel (`vercel:dpl_…:node-<version>-<arch>`). A missing `VERCEL_DEPLOYMENT_ID` at runtime shows up as `build-id-unavailable`.
   5. Only then enable the calculation flow (B11 route/UI, separate approval). Source calculations saved before step 3 need a new SPEICHERGRENZE run (no provenance record).

**Residual risks (not addressed in B9):**
- Source provenance (prerequisite 1 above): in production since 2026-12-15. Source calculations saved before the SPEICHERGRENZE deploy of that day have no record and need a new SPEICHERGRENZE run (`recalculation-required`). Before provenance, an owner could author or alter their own source row and PV before a job was created. A job freezes both at create (source copy + PV SHA-256), so later edits cannot change an existing job; a later PV replacement makes its chunks fail with `PV_MISMATCH`.
- The service-role key is provisioned as a server-only, Sensitive env var for the Speicherwert app (Production, 2026-12-15). Readiness (item 6) proves that the configured server client reaches a database with the current Speicherwert schema as service role; it cannot tell whether that database is the intended project (URL and key must be checked when setting them).
- No retention/cleanup of pending jobs and pricings. Build pinning adds more of them: every deployment leaves the unfinished jobs of the previous build behind.
- The per-instance slot only limits blocks inside one server process; if Vercel runs several instances, each may compute one block (of different jobs) at the same time, which is intended.

**Not in B9:** UI/route of Speicherwert, retention/cleanup of pending jobs, production rollout.

## 8d. App skeleton (B10)

`apps/speicherwert` (Next.js 16, port 3002 locally) as deployed in B10 is a session reader only: the shared `@pv-auth/session` cookie pipeline, a header with the Hub login (`next=speicherwert`) and Hub logout (`returnTo=speicherwert`), and one placeholder page stating that no calculation is available yet (`noindex`). The deployed build imports no physics, economics or persistence package and holds no service-role key; the B11 calculation flow (§8e) exists locally only and is off by default. The user-visible product name is still open (§9 item 1); the page uses the descriptive term „Finanzieller Speichernutzen“. Vercel settings and environment variable names: `docs/deploy.md`.

Deployment decisions (owner, 2026-12-14): own Vercel project `speicherwert`; `speicherwert.pvnavigator.de` is the only custom domain (no separate Preview hostname); Production Branch `feat/speicherwert` until the merge to `main`. The return to the app after Hub sign-in/sign-out requires a deployed Hub build that contains the `speicherwert` alias. **Live and verified (owner, 2026-12-15):** the Hub redirect fix is deployed and the round trip was checked with a real account.

## 8e. Calculation flow and results page (B11; in production since 2026-12-16)

**Gate.** Off unless `SPEICHERWERT_CALCULATION_ENABLED` is exactly `1` (set on Production since 2026-12-16; unset in Preview and Development): `/berechnung/[calculationId]` and `/api/jobs*` answer 404, `/berechnung` shows the placeholder. When on, every calculation page render and API request first runs the server readiness check (`src/server/readiness.ts`, wrapping `checkSpeicherwertReadiness`; cached per instance 60 s when ready, 10 s when not) and refuses with „Die Berechnung ist derzeit nicht verfügbar. Bitte versuchen Sie es später erneut.“ (HTTP 503) while it fails. Each fresh evaluation is logged as `[speicherwert] readiness {"ready":…,"problems":[…],"buildIdSource":…,"simulationBuildId":…}`, never the key. `/berechnung` runs the check also while the flag is off (log only), so a deployment's readiness can be read before enabling (rollout step 4, `docs/deploy.md`). API requests must be same-origin JSON POSTs; the user comes from Supabase Auth (`createSpeicherwertServerContext`).

**Routes** (`src/app/api/jobs/…`, `runtime = "nodejs"`):
- `POST /api/jobs` `{calculationId}`: reads the user's own SPEICHERGRENZE row (RLS, `product_key = speicher_grenze`), then `createSpeicherwertJob` → `{status: "started", reusedCompleted, progress}` or `{status: "recalculation-required", reason, message}`.
- `POST /api/jobs/[jobId]/block` (`maxDuration = 300`): one `runNextJobBlock` → `running` / `complete` (with progress) / `busy` (`reason`, `retryAfterSeconds`, German message) / `restart-required` (message of §8c).
- `POST /api/jobs/[jobId]/progress`: stored progress of the job (owner read; read by the browser after each `busy` wait).
- `POST /api/jobs/[jobId]/pricing` `{importCtPerKwh, feedInCtPerKwh}`: `priceCompletedJob` with `ct / 100` EUR/kWh, feed-in as one segment for operating years 1–15, then the display model.

**Pages.** `/` is the public product landing page (since 2026-12-26; Solar Intelligence design from 2026-12-27 in `src/landing/solar`, no saved data in its content; demo and process animation display the frozen reference dataset of an anonymous reference system, see below) and `/berechnung` the start page with the two entry paths (next paragraph). `/berechnung/[calculationId]` shows the source (address, PV with roof count, household consumption, heat pump, EV strategy, reserve, planning size) and the price form: „Strompreis im 1. Jahr (ct/kWh)“ (gross variable price without Grundpreis, > 0 and ≤ 100) and „Einspeisevergütung (ct/kWh)“ (fixed for 15 years, 0–100), at most two decimals, no prefilled values. The bounds are input plausibility limits, not model assumptions. The commissioning year of the sample is not asked: it does not enter the v1 model.

**Landing reference dataset.** `apps/speicherwert/src/landing/solar/reference/referenceDataset.json` is generated by `research/speicherwert-landing-reference/generate.ts` with the unmodified engine (battery model 1.3.1, curve `usable-capacity-linear-100-80-70-v1`, 28 capacities 3–30 kWh × 15 operating years × 15 weather years 2006–2020, H25 dynamised, no backup reserve). It stores only the physical meter ledger (ΔI, ΔE per capacity and operating year, weather-year means, full precision), the SPEICHERGRENZE sizing sweep (full cycles per size; technical boundary and planning capacity ⌈C250 / 0.8⌉), baseline means and one hourly summer day for the process illustration (weather year closest to the 15-year mean PV yield, 20 June, planning capacity, new battery). Euro amounts are never stored: the landing page prices the ledger in the browser with `calculateStorageBenefitScenarios` / `benefitHorizonTotals` (`@energy-economics/core`), so price changes need no simulation. The reference system is the anonymous Munich reference point of the B7 benchmark (single roof 35° south, 6 kWp, weather replay from `research/speicherwert-benchmark/pvgis-fixtures`) with 6,200 kWh annual consumption and the example prices 32 / 8 ct/kWh, 2 %. The file has no timestamp; `vite-node research/speicherwert-landing-reference/generate.ts -- --check` regenerates it in memory and compares bytes. `--live` fetches real PVGIS instead of replaying the recorded responses.

**Start page, source check and handoff (2026-12-16).** `/berechnung` offers „Vorhandene Berechnung verwenden“ and „Neue Anlage berechnen“ (link to the SPEICHERGRENZE form). `loadSourceList` (`src/server/sourceList.ts`) reads the newest 50 calculations once through the user's session (RLS; selected snapshot fields only) and checks them with one `check_speicherwert_sources` call (migration `20261216120000`). `assessSourceCalculations` (`@speicherwert/store`) applies the same provenance rule and `assessSourceReuseV1` as `createSpeicherwertJob`, which stays authoritative together with the database. Outcomes:
- *usable:* grouped by address, newest first, link to `/berechnung/<id>` (`prefetch={false}`);
- *recalculation required:* only for a definite answer (no or mismatching provenance, incompatible model version, no stored PV profile); marked „Neuberechnung nötig“, link to the SPEICHERGRENZE report;
- *check failed:* a technical failure of the check or of the list read; never shown as „Neuberechnung nötig“, always with a retry („Erneut prüfen“/„Erneut versuchen“);
- *invalid:* a malformed row; logged and listed as not usable, never hidden.

`/berechnung/[calculationId]` runs the same check before it shows the price form. Below 1024 px the price form stays visible until a calculation starts (`Workspace` prop `inputsFirst`); afterwards the inputs collapse into the panel as before. The finished SPEICHERGRENZE report ends with „PDF herunterladen“ (primary); below a rule follows the optional section „Wirtschaftlichkeit mit SPEICHERWERT prüfen“ (`SpeicherwertAction.tsx`), whose secondary link „In SPEICHERWERT weiterrechnen“ opens `/berechnung/<id>`; only the id is passed. The button is inactive while the robustness analysis runs, hidden for edited inputs and unsaved results, and replaced by a hint for older reports (`speicherwertSourceStatus`). Expired session: sign-in on the Hub with `next=speicherwert-calculation:<id>` returns to the same calculation (`docs/auth.md`). Measured with 60 stored calculations of one user: 4 Supabase requests per start-page load (2 session checks, 1 list read, 1 batched check), plus one readiness probe at most once a minute.

**Browser flow** (`src/calculation/runCalculation.ts`, React-free): start → blocks one after another until complete → pricing. Entered prices are written to the URL (`?strompreis=…&einspeisung=…`); a page with valid prices in the URL resumes on load, so a reload during progress continues with the same job (create is idempotent per build) at the next missing block. `busy` waits `retryAfterSeconds` (≤ 10 s) with a German note („Diese Berechnung läuft bereits in einem anderen Fenster oder Tab …“ / „Der Server rechnet gerade eine andere Berechnung …“), at most 90 times in a row; after each wait the browser reads the stored progress (`/progress`) before the next block request. Network errors and HTTP 500/502/503/504 are retried after 3, 6 and 12 s, then shown with „Erneut versuchen“; other errors are shown at once. `restart-required` shows the §8c message and „Berechnung neu starten“ (creates or resumes the job of the current build); `recalculation-required` shows the store's message and a link to the source result in SPEICHERGRENZE. A tariff change on a completed job calls only the pricing route; the ledger is not touched.

**Display model** (`src/server/buildReport.ts`, kind `speicherwert-report/v1`, `sample: false`): selects and rounds the stored pricing (cents, 0.1 kWh, 0.1 %); horizon breakdowns come from `benefitHorizonTotals` (`@energy-economics/core`, Σ over years 1…T in year order, so `benefitEur` equals `K_10`/`K_15` exactly); the usable capacity per year is the ledger's `stateOfHealth`, the end-of-year value is read from the same locked curve (display only). Source facts come from the job's frozen input; the planning-size marker only from a source whose provenance is still valid and only if it lies on the compared axis (else „nicht verfügbar“ and no marker). The builder refuses a pricing of another ledger, an EV mode or reserve that contradicts the job, unknown curves, load pipelines or price scenarios. The results page (`ReportResult`) is the reviewed sample layout; for real data it says „Ihre Anlage“ and names the prices as the user's entries. `reserveCoverage` lists every compared size with operating years whose ledger rows carry `reserveCoversCapacity` (years ascending, largest `effectiveCapacityKwh` of those years rounded to 0.1 kWh); for the selected size the overview shows „Notstromreserve: In den Betriebsjahren 9–15 ist die verbleibende nutzbare Kapazität dieses Speichers (höchstens 2,5 kWh) vollständig durch die Notstromreserve von 2,5 kWh belegt. Im Normalbetrieb entlädt der Speicher dann nicht; sein Eigenverbrauch und die Selbstentladung fallen weiter an.“ (single year: „Im 15. Betriebsjahr …“). A ledger row without the flag is refused.

**Checked locally (2026-12-15)** — see the B11 report; browser (Chrome, headless, Playwright) → Speicherwert production build (`next start`) → local Supabase, B7 combined case (3 roofs, Luft/Wasser 4000 kWh, storage-first EV, reserve 1 kWh) from a real SPEICHERGRENZE run:
- flag off → 404 page and API; flag off, `/berechnung` still logs readiness; no service-role key → German unavailability notice, API 503, readiness logged with problems, no job row;
- build 1 killed during block 2 → the open page retried and showed `restart-required`; the build-1 job stayed pending with years 1–5 (abandoned; cleanup is a follow-up);
- restart → job of build 2; a second tab on another server instance of the same build got `busy` (`job-block-active`) until the block was done; reload of the first tab during progress resumed the same job at the stored years; every block was computed once;
- final figures: every K_10/K_15 the page showed (3 scenarios × 28 sizes, at 35/8 ct, at 40/7 ct, after reload and in build 3) equals `@energy-economics/core` applied to the stored ledger, rounded as displayed (168 values per state, 0 mismatches); planning size 10 kWh preselected and marked (K_10 / K_15 at 2 %: 5 513 / 8 413 € at 35/8 ct, 6 763 / 10 280 € at 40/7 ct). The stored pricings equal a fresh pricing exactly; the stored ledger (three blocks of the Next production build, one interrupted and resumed) matches an uninterrupted direct run (vite-node) in structure, with 3 711 of 90 812 kWh values different by at most 3.6e-12 kWh. Timings (M1, Node 25.2.1): ≈ 30 s per block, 95 s for three blocks;
- repricing (40 / 7 ct) called only the pricing route, stored a second pricing, ledger unchanged; reload of the completed page: start + pricing only, identical figures, no new pricing row; a third build reused the completed job (`reusedCompleted`, no block); a source without provenance record → `recalculation-required` with the German message and link.

**Worker thread (B11, 2026-12-15).** The CPU part of a block (scenario preparation from the frozen job input and pinned PV, `simulateOperatingYears`, ledger validation) runs in a Node worker thread: `computeLedgerBlock` (`@speicherwert/store/compute`, no database access) inside `src/server/blockWorker/blockWorker.ts`. Loading the pinned PV, the lease, all writes and finalize stay in the main thread (`runNextJobBlock`, injectable `compute`). The lease is now also renewed on a 1 s timer (still at most every 15 s); a failed renewal aborts the computation (worker terminated, request ends `busy`, nothing written). One fresh worker per block, terminated after the result, on abort and after 270 s; at most one per process (the per-instance slot admits one block; a second worker is refused as a programming error). A worker crash or exit without a result is `PVN_SPEICHERWERT_WORKER_FAILED` (HTTP 500): the lease is released at once and the browser's retry (3/6/12 s) recomputes the window. A second request for the job this instance is computing (e.g. a reload) now gets `busy`/`job-block-active` instead of `instance-busy`. After a `busy` wait the browser reads `POST /api/jobs/[jobId]/progress` (owner read, same job) before the next block request, so the page shows years another request stored meanwhile (before: the progress of the last busy answer, up to one block behind).
- *Packaging:* Next 16 (Turbopack) does not bundle `new Worker(new URL(…))` targets on the server; it copies them as static assets. `scripts/build-block-worker.mjs` (esbuild, devDependency) therefore bundles the worker into `worker-dist/block-worker.mjs` (2.4 MB, only `node:worker_threads` external) before `next dev`/`next build`; `next build` copies it to `.next/server/assets/block-worker.<hash>.mjs`, lists it in the file trace of the block route, and resolves it at runtime as an absolute `file:` URL in the route chunk. The worker spawn is imported only by the block route (in page chunks the same URL becomes a relative pseudo-URL).
- *Numerics:* the worker bundle computed the same ledger as an uninterrupted direct run (vite-node, esbuild transform) byte for byte (0 of 90 812 kWh values differ); the earlier inline run inside the Turbopack bundle differed by ≤ 3.6e-12 kWh. Final figures and pricings equal the earlier inline run (reference below).
- *Vercel Preview (2026-12-15, database-free bench branch, combined case, years 1–5 and 11–15):* worker starts from the default build's asset; 73.6–77.0 s per block on a 2.5 GHz host (inline 80.2 s on the same instance); RSS main + worker ≤ 605 MiB (cgroup peak ≤ 633 MiB of 2 GiB); validation passed; parity with the B7 Vercel ledger within 1e-6 kWh (max 3.6e-12 kWh); the busy instance answered lightweight requests as fast as an idle one; runtime build id matched the deployment (`docs/deploy.md`; `research/speicherwert-benchmark/vercel-worker/REPORT.md`). *Not verified on Vercel:* the database round trip and a worker crash there.

**Checked locally with the worker (2026-12-15, final run; an earlier run gave the same results and timings within ±70 ms and found the progress defect fixed above)** — same setup and case (fresh SPEICHERGRENZE source, same address and inputs), Speicherwert production build:
- build: worker asset in `.next/server/assets` and in the block route's trace; self-contained;
- injected worker crash (test-only preload terminating the first worker after 6 s): block answered 500, lease released, browser retried, window 1–5 recomputed once (28.9 s) and stored;
- during block 2 (lease 6–10 held before and after, worker not done): page `GET /berechnung/[id]` 67–125 ms, `GET /` 64–79 ms, `POST /api/jobs` 94–124 ms, busy block answer 64–137 ms (3 rounds each); reload of the computing tab 190 ms (TTFB 94 ms), then start 263 ms with the stored 5 of 15 years and busy 145 ms; a second tab (390 px) loaded in 150 ms and showed the busy note. Before the worker these waited for the block (28–33 s);
- after the busy wait the page read the progress route and showed the stored 10 of 15 years while its own request computed block 3;
- server killed (SIGKILL) during block 3, same build restarted: the page retried, got `busy` with the stored 10 of 15 years until the killed request's lease expired, then took over; complete 84 s after the kill (lease expiry ≤ 60 s + one block). Worker log over the whole job: window 1–5 started twice (injected crash), 6–10 once, 11–15 twice (kill), each `done` exactly once (28.9 / 30.0 / 29.5 s) — no duplicate computation;
- final figures at 35/8 and 40/7 ct (3 scenarios × 28 sizes, headline 5 513 / 8 413 € and 6 763 / 10 280 €; K_10/K_15 in cents 5 512.92 / 8 412.52 and 6 763.25 / 10 280.38) identical to the inline run above; stored pricings equal a fresh pricing exactly; repricing, reload of the finished page, build-3 reuse and `recalculation-required` behave as before;
- reserve note with real ledger flags (second source, reserve 2.5 kWh): 3 kWh shows „In den Betriebsjahren 9–15 … (höchstens 2,5 kWh) … Notstromreserve von 2,5 kWh …“ (3 × 0.83 = 2.49 kWh ≤ 2.5 kWh from year 9), 4 kWh shows no note (4 × 0.71 = 2.84 kWh); 3 kWh has a negative benefit there (−143 / −351 € at 35/8 ct), consistent with standby consumption of a battery that is almost entirely reserved;
- mobile (390 px): idle, progress, restart-required, busy (second tab and after reload), recovery, result, reserve note and recalculation-required screenshots reviewed; no horizontal page overflow in any state; the progress line now breaks before „·“.

**Not covered:** abandoned pending jobs (cleanup follow-up), Methodik (B13), PDF (B14), the database round trip and flag-on flow on Vercel (rollout steps in `docs/deploy.md`; the worker Preview check is done).

## 8f. Saved evaluations and the Hub account (2026-12-17; in production since 2026-12-22)

**Saved-evaluation view.** `/berechnung/<calc>?auftrag=<job>&bewertung=<pricing>` shows one stored pricing exactly as saved. The three ids must be UUIDs; one parameter alone or a malformed value gives 404. The URL is built by `getSpeicherwertEvaluationUrl` (`@pv-auth/session`). The view sits behind the same `SPEICHERWERT_CALCULATION_ENABLED` gate as the flow. It has **no readiness check and no source check**, so a saved result stays reachable while those checks fail. Nothing is computed or written: no job, block or pricing request on load, refresh or return after sign-in. `loadSavedEvaluation` (`src/server/savedResult.ts`) reads in this order:
1. The source row through the user's session (RLS, `product_key = speicher_grenze`).
2. `loadStoredPricedJob` (`@speicherwert/store`, owner-scoped RPCs only). The job must be complete and its `source_calculation_id` must equal the route id. The ledger digest is re-verified. The pricing must belong to that job and to its ledger SHA-256.
3. The entered prices, read back from the stored assumptions by `pricesFromAssumptions`. It accepts one import price and one feed-in segment for operating years 1–15. The value `ct / 100` must round-trip within 1e-12 EUR/kWh, which is float noise and far below 0.01 ct. Anything else is refused.
4. The display model: the unchanged `buildJobReport`, dated with the pricing's `created_at`.

Outcomes:
- *not found* (404): an unknown or foreign calculation, or ids that do not belong together. These cases are indistinguishable on purpose.
- *unreadable*: a stored pricing this version cannot show. The page says „Gespeicherte Bewertung nicht lesbar“ and links to tariff entry. Prices are never guessed.
- *read failed*: a technical failure. The page says „Laden gerade nicht möglich“ and offers a retry.
- *provenance unchecked*: the read-only provenance check failed technically. The report still renders, without the SPEICHERGRENZE sizing figures and the planning marker, plus a notice.

Signed out, the page links to Hub sign-in with `next=speicherwert-evaluation:<calc>:<job>:<pricing>` (`docs/auth.md`), which returns to the same evaluation. The header's „Anmelden“ does the same on a saved evaluation (`HeaderSignInLink`, `src/components/headerSignIn.ts`: the root layout cannot read the query, so a client component reads the URL). On the workspace `/berechnung` (also with a trailing slash) it uses `next=speicherwert-berechnung`, so the sign-in returns to the workspace (`docs/auth.md`). On every other page, and for a malformed evaluation URL, the header keeps `next=speicherwert` (landing page).

**Tariff change from the view.** A tariff change calls only the pricing route, as in §8e. `POST /api/jobs/[jobId]/pricing` now also returns `pricingId`. After every successful pricing the browser replaces the URL with the evaluation form (`urlWithEvaluation`, `src/calculation/urlState.ts`), which drops `strompreis`/`einspeisung`. A refresh then re-reads the stored pricing instead of posting prices again. Entering new prices sets the price parameters and drops `auftrag`/`bewertung` (`urlWithPrices`).

**Hub account** (`apps/pvnavigator-web`, no physics imports). Two read-only functions from migration `20261217120000` (`supabase/README.md`):
- `list_speicherwert_evaluations()` is granted to `authenticated` and scoped to `auth.uid()`. It returns one row per source calculation that has at least one pricing on a completed job. Each row holds the newest pricing (`created_at desc, id desc`): its source, job and pricing ids, its time, the import and feed-in price in ct/kWh (feed-in only for a single segment), and the number of pricings. The Hub reads it once per page with the user's session. A malformed or duplicate row makes the whole answer a load error, never a silent drop.
- `check_speicherwert_eligibility(p_user_id, p_calculation_ids)` is `service_role` only and accepts at most 50 ids. It gives the same verdict, in the same order of checks, as `assessSourceCalculations`: reuse policy v1 (`private.speicherwert_assess_source`), provenance record, unreadable metadata, stored PV. Results are `usable`, `recalculation-required` (with reason) or `invalid`. Foreign and unknown ids are left out. The Hub calls it only on `/konto/berechnungen`, only for calculations without a saved evaluation, in batches of 50 with at most 2 in flight. The user id comes from Supabase Auth on the Hub server. A failed batch, a missing id in the answer or a missing service-role key marks only the affected calculations as *check failed*. That is a temporary state („… lässt sich gerade nicht prüfen.“), never shown as „Neuberechnung nötig“.

Evaluations and eligibility load independently, so opening a saved evaluation never depends on the check. `/konto/berechnungen` is the default account page; `/konto` redirects there (`src/lib/kontoRedirect.ts`; profile and invoice answers go to `/konto/profil`). It groups calculations by address, with one entry per source calculation, newest first. An entry shows the creation date and time (Europe/Berlin), the stored inputs that tell configurations apart (PV power, number of roof surfaces, household and heat-pump consumption, EV, reserve, and power, orientation and tilt per roof surface; missing or unreadable roof data is left out, never completed), and the reports of exactly that calculation. Links that open a finished report are labelled „Speicherwert-Bericht öffnen“ (saved evaluation) and „Speichergrenze-Bericht öffnen“ (technical report); these labels were set by the owner. The evaluation is matched to its entry by `source_calculation_id`, so both links belong to the same calculation even when several share the address. The financial state of an entry is one of: evaluated (opens the newest pricing), eligible („Speicherwert berechnen“ → `/berechnung/<calc>`), recalculation required, invalid, or check failed. If the evaluation list itself cannot be loaded, one notice above the entries says so.

**Hub flag.** `ACCOUNT_SPEICHERWERT_ENABLED` (server-only) must be exactly `1`; set on Production since 2026-12-22. When unset, the Hub makes no SPEICHERWERT request and shows SPEICHERGRENZE reports only. Release order is in `docs/deploy.md`: the Hub links to saved evaluations only after SPEICHERWERT serves them.

**Checked locally (2026-12-17).** Setup: dev servers of the Hub (flag on), SPEICHERGRENZE and SPEICHERWERT against local Supabase, headless Chrome at 1440 and 390 px. Test data: two accounts; account A has three calculations at one address (one with three pricings, one eligible, one without a provenance record) plus two other addresses, and account B has one evaluated calculation. Results:
- The account opens the newest pricing.
- Refresh, sign-out and the return after sign-in show the same evaluation and prices.
- The counts of jobs, ledger years and pricings, and the row versions (`xmin`), were unchanged after open, refresh, sign-in return and the start page of an eligible calculation.
- Account B gets 404 for A's evaluation and A's calculation.
- No horizontal overflow.

**Checked in production (2026-12-22, release `c318b58`).** Migration `20261217120000` applied; Hub, SPEICHERGRENZE and SPEICHERWERT deployed; flag set and the Hub redeployed (`docs/deploy.md`, account reports). The owner opened an existing saved evaluation signed in, refreshed, and signed out and in again: the same prices and figures each time. In Meine Berechnungen the source entry showed both report links, and „Speicherwert-Bericht öffnen“ opened the newest saved evaluation with the stored figures. The owner's job and pricing counts, read with SELECT only, were unchanged by opening, refreshing and the sign-in return; no pricing request reached SPEICHERWERT for these views.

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
3. ~~**Reserve boundary in the UI**~~ → decided (owner, 2026-12-15): a short German note in the selected-size details (overview, below the two results) when the reserve takes all remaining usable capacity, naming the affected operating year or range, the largest usable capacity in those years and the reserve (`ReserveCoverageNote`, from the ledger flag via `buildJobReport` → `reserveCoverage`).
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
8. **Compute strategy (owner decision 2026-12-13; confirmed 2026-12-15 after the Vercel Preview benchmark):**
   - storage-first cases (incl. combined): 3 chunks of 5 operating years, run sequentially (§8c prerequisite 5);
   - Vercel Preview measurement accepted: ≈ 50–53 s per block, target ≤ 180 s per block; Hobby plan limits: 300 s per request, fixed 2 GB / 1 vCPU (§8c prerequisite 3);
   - all other cases measured 5–7 s locally;
   - PV is fetched once and never per chunk;
   - merge with `mergeOperatingYearResults` (`packages/energy-simulation/src/operatingYearChunks.ts`), which is verified exact;
   - details and timings: `research/speicherwert-benchmark/REPORT.md`;
   - still to confirm in a production-like environment;
   - approximations only with a documented error against the exact method.
9. **Persistence (implemented in B9, §8c; in production since 2026-12-15):**
   - decided (owner, 2026-12-13): v1 requires the PV profile stored with the source calculation, otherwise recalculation-required; no job-side PVGIS fetch, no caller coordinates; new SpeicherGrenze calculations store their PV; authoritative writes only on a trusted server path (service role + session-verified user id); `@speicherwert/store` stays a package; per-weather-year flows are stored (ledger years);
   - still open: retention of pending/abandoned jobs and of pricings. The source provenance record (§8c, B11 prerequisite 1) is implemented and in production since 2026-12-15.
10. **Capacity axis display:**
    - whether to also highlight the technical size;
    - behaviour when the planning size is above 30 kWh.
    - The simulated axis is decided: 3–30 kWh nominal.
    - Since SPEICHERGRENZE sizing rule `dc-full-cycles-reserve-additive-v1` (2026-12-26,
      `docs/internal/speicher-physics-model.md` §10) the transferred sizes mean: technical size
      without reserve, planning size ⌈(technical size + reserve) / 0.8⌉. SPEICHERWERT code is
      unchanged: it still simulates every nominal size with the fixed kWh reserve and shows a
      transferred size only when it lies on the axis (`sizeOnAxis`). With a reserve the
      planning size leaves the axis earlier: from technical size 23 kWh at 1.5 or 2 kWh reserve,
      22 kWh at 3 kWh (25 kWh without reserve); it is then shown as „nicht verfügbar“. Sources
      saved before that rule keep their frozen sizes (reserve inside the C250 sweep).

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
| `zero-storage-baseline-v3` (EV-first; formerly `-v2`) | battery_simulation | §6 |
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
