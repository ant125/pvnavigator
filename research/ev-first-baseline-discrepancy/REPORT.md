# B1 — EV-first PV-surplus baseline discrepancy (measurement)

Research only. Production code unchanged. Run on 2026-12-13 at HEAD `069aed5`, battery model `1.2.0`.

## Question

In EV-first PV-surplus charging (`chargingStrategy: "pv-surplus"`, no `phaseMode`), the SpeicherGrenze 0 kWh baseline is `SC0 = Σ min(pv, load)` (`packages/pv-core/src/physicalKernel.ts:589`). Here `load` includes the EV's grid-only charging (`evGridOnlyKwh`). Battery runs keep that slice on the grid (`battery.ts:330-334, 439`).

The discrepancy per weather year is:

```
δ = Σ_steps [ min(pv, load) − min(pv, load − evGridOnly) ]     (kWh/a)
```

Baseline grid import (`load − SC0`) and baseline grid export (`pv − SC0`) are **both understated by δ**.

The proposed per-step bound was δ_step ≤ 15 W × 0.25 h = 3.75 Wh. The proposed annual bound was ≤ 131.4 kWh/a. Both were unverified.

## Method

- **Script:** `run.ts`, run with `npx vite-node --config research/ev-first-baseline-discrepancy/vite.config.ts research/ev-first-baseline-discrepancy/run.ts`.
- **Production code paths, unchanged.** The only stand-in is the existing `server-only` test stub, aliased as in `apps/speicher-physik/vitest.config.ts`. The mirrored branch is `calculateSpeicherResult.ts:407-500`.
  - **PV:** `loadCombinedHourlyPvByYear` (PVGIS v5_2, SARAH2, `loss=14`, 2006–2020, one range request), then `adaptPvToTimeStep` → 35 040 steps.
  - **Household:** `buildHouseholdLoadForPipeline`, with the production default pipeline (H25 dynamised).
  - **Heat pump:** `buildHeatPumpLoadComponent`, built once and reused for all years.
  - **Load merge:** `mergeHouseholdLoadComponents`.
  - **EV:** `resolveEvSurplusLoadForYear`, with auxiliary reservation 3.75 Wh per step.
- **Kernel cross-check:** each weather year also ran `runPhysicalKernel` with `getEvGridOnlyForYear` and sizes 3/10/30 kWh. Its `selfConsumptionWithoutStorageKwh` equals the measured "current" SC0 bit for bit (`Object.is`) in **all 600 setup-years**.
- **Year-boundary split:**
  - **Tail** = steps at or after the year's last departure. The final range has target 0, so all grid charging there is the cyclic year-end top-up (`extraTailGrid`, `surplusDispatch.ts:530-567`).
  - **Head** = steps before the first departure (1 January).
- **Grid:**
  - PV cases: Hamburg 6 and 10 kWp; München 10 and 15 kWp; all 30° south. The coordinates are public city reference points.
  - Load: household 4 000 kWh/a.
  - EV: 15 000 km/a, 18 kWh/100 km, 60 kWh battery unless stated otherwise.
  - 10 EV setups × 4 PV cases × 15 weather years = 600 setup-years.
  - Runtime 158 s including 4 PVGIS fetches.

| Setup | Description |
|---|---|
| S1 | Commuter (test fixture): window WD 18–07, SA 10–16, SU 10–20, 11 kW, workplace charging |
| S2 | Home office, window daily 08–24 (departure 24:00), 11 kW |
| S3 | as S2, 3.7 kW |
| S4 | as S2, plus Luft/Wasser heat pump 4 000 kWh |
| S5 | as S2, 25 000 km |
| S6 | as S2, departure reserve 20 kWh |
| S7 | At home during the day, departure 16:00 (window daily 18–16), 11 kW |
| S8 | as S7, 3.7 kW, reserve 10 kWh |
| X1 | Stress, not representative: 25 000 km, 2.3 kW, reserve 30 kWh, window 08–24 |
| X2 | Stress, not representative: as X1 with departure 16:00 |

## Results (kWh per year; mean and worst over the 15 weather years)

| Setup | HH-6 mean / worst (year) | HH-10 mean / worst | M-10 mean / worst | M-15 mean / worst | Grid-only EV charging, mean kWh/a (HH-6 … M-15) |
|---|---|---|---|---|---|
| S1 commuter | 0.008 / 0.023 (2006) | 0.003 / 0.015 (2012) | 0.003 / 0.011 (2010) | 0.000 / 0.004 (2012) | 751 … 116 |
| S2 home office 11 kW | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 526 … 2 |
| S3 home office 3.7 kW | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 526 … 2 |
| S4 home office + HP | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 694 … 7 |
| S5 high mileage | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 1 339 … 55 |
| S6 reserve 20 kWh | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 550 … 6 |
| S7 departure 16:00, 11 kW | 0.176 / 0.311 (2009) | 0.063 / 0.094 (2007) | 0.009 / 0.052 (2013) | 0.002 / 0.030 (2014) | 539 … 2 |
| **S8 departure 16:00, 3.7 kW** | **0.582 / 0.861 (2010)** | 0.250 / 0.481 (2010) | 0.045 / 0.150 (2010) | 0.007 / 0.086 (2014) | 550 … 3 |
| X1 stress, departure 24:00 | 0.002 / 0.011 (2009) | 0 / 0 | 0.001 / 0.008 (2008) | 0 / 0 | 1 527 … 342 |
| X2 stress, departure 16:00 | 6.915 / **8.149** (2010) | 4.598 / 5.908 (2013) | 4.044 / 5.870 (2010) | 2.644 / 4.284 (2010) | 1 698 … 388 |

**Year boundary:**
- **Year-end tail top-up:** grid energy after the last departure reached up to 14.38 kWh in one year (mean up to 9.1 kWh/a in S5/X1). Its contribution to δ was **0.000 kWh in every setup-year**. The tail grid is placed on the latest connected slots before 31 Dec 24:00, which have no PV.
- **January head:** at most 0.090 kWh/a (X2), at most 0.030 kWh/a in the representative setups.
- The rest of δ comes from ordinary pre-departure top-ups.

**Bound checks:**
- **Per step:** max δ_step = 3.750 Wh, reached but never exceeded. 0 violations in 21 024 000 steps.
- **Annual:** every year ≤ 131.4 kWh/a. The observed maximum is 8.15 kWh/a (stress) and 0.86 kWh/a (representative), i.e. 6.2 % and 0.66 % of the bound.
- **Identities:**
  - corrected − current baseline import = δ = corrected − current baseline export (max error 5.7·10⁻¹¹ kWh);
  - the tail/head/other split sums to δ;
  - corrected baseline import and every battery-run import (3/10/30 kWh) contain all grid-only EV energy.

**Why the bound holds:**
- The EV's surplus offer is `pv − inflexible load − aux` (`surplusDispatch.ts:157-190`).
- In the legacy path, grid is added only to slots whose PV-surplus take left power headroom (`surplusDispatch.ts:451-463`). In those slots the surplus offer was taken in full.
- So the PV left beyond inflexible load plus EV surplus is at most the 3.75 Wh auxiliary reservation.
- The annual 131.4 kWh/a is therefore a valid but very loose ceiling (35 040 × 3.75 Wh).
- The tail uses the same `applyRange` code, so the per-step argument also covers the year boundary. This is confirmed by measurement.

## Effect on benefit "battery vs 0 kWh"

- δ changes only the baseline, so it is **identical for every battery size**.
- Both ΔI (avoided import) and ΔE (lost feed-in) are understated by δ, so the annual benefit is understated by `δ · (p − f)`.
- Illustration only (not production constants): with p = 0.35 €/kWh and f = 0.078 €/kWh, the effect is ≈ 0.23 €/a in the worst representative case (S8, HH-6, 2010) and ≈ 2.2 €/a in the stress case.

## SpeicherGrenze outputs that B2 will change (EV-first PV-surplus only)

- `kernel.averageSelfConsumptionWithoutStorageKwh` → `speicherGrenz.averageSelfConsumptionWithoutStorageKwh` (`calculateSpeicherResult.ts:320`) and `verifiedResult.energy.year.selfConsumptionWithoutStorage` (:790).
- **Displayed through:**
  - `deriveSpeicherBusinessMetrics.ts:128-130, 306` ("ohne Speicher" values, increments vs 0 kWh);
  - `SpeicherReportView.tsx:1177`;
  - PDF `buildDisplayModel.ts:961`.
- **Robustness:** `robustnessSimHelpers.ts:75`. The kernel also runs with `getEvGridOnlyForYear` in `wpuqRobustness.ts:243`, `wpuqWwRobustness.ts:236` and `technicalDayProfiles.ts:442`, so the fix propagates there automatically.
- **Unchanged:**
  - battery runs, cycles and therefore the 250-cycle sizing rule;
  - no-EV, unmanaged EV and storage-first EV;
  - stored reports (historical snapshots).

## Conclusions for B2

1. The inconsistency is real and confirmed, but small:
   - mean ≤ 0.58 kWh/a and worst ≤ 0.86 kWh/a in the representative setups;
   - ≤ 8.15 kWh/a in a deliberately adverse stress case;
   - **0** for departures at night or at 24:00.
2. The year-end grid top-up contributes **0 kWh** in all 600 setup-years. The proposed bound holds at the year boundary.
3. **131.4 kWh/a** is confirmed as a valid upper bound, but it is loose. The measured worst case is ≤ 6.2 % of it.
4. The B2 fix (`SC0 = Σ min(pv, load − evGridOnly)`) changes SpeicherGrenze outputs for this EV mode by at most ≈ 1 kWh/a in realistic cases. It makes the baseline exactly consistent with battery runs, which Speicherwert's import/export identities require.

## Limits

- Synthetic EV setups. 4 PV cases, south only. One household size, no east/west roofs, no multi-roof.
- Only the legacy EV-first path. Storage-first EV (`phaseMode`) is not affected by this issue.
- PVGIS fetched live on 2026-12-13. `results.json` holds every per-year row for reproduction.

---

# Addendum B2/B3 (2026-12-13)

B2 corrected the baseline in `runPhysicalKernel` (`selfConsumptionExcludingGridOnly`, `packages/pv-core/src/physicalKernel.ts`). B3 pinned the corrected output in a golden master. `BATTERY_MODEL_VERSION` stays `1.2.0` (owner decision).

## Why the integration test shows 9.97 kWh while B1 shows ≤ 0.86 kWh/a

`apps/speicher-physik/src/lib/evFirstBaselinePropagation.test.ts` measures δ = 9.970 kWh for weather year 2019. Step-level breakdown of that fixture:

| Quantity | Value |
|---|---|
| Steps with δ > 0 | 2 667 |
| … of which exactly 3.75 Wh (the per-step cap) | 2 650 |
| Days with δ > 0 | 329 of 365 (≈ 8.1 steps per day) |
| Grid-only EV steps / energy | 2 814 steps / 2 334 kWh |
| … in steps with PV > 0 | **2 814 / 2 334 kWh (100 %)** |
| Upper limit for this fixture (2 814 × 3.75 Wh) | 10.55 kWh |
| Synthetic PV | 1 752 kWh/a |

The per-step bound from B1 holds (max 3.75 Wh, plus a 1·10⁻¹³ kWh rounding residue). The size of δ comes from fixture inputs that are deliberately unrealistic:

1. **PV shape.** `syntheticPv15()` is a flat 0.15 kWh per step (0.6 kW) from 08:00 to 16:00 on all 365 days. There is no night-time ramp, no season and no cloud. PV ends exactly at the 16:00 departure, so every pre-departure top-up slot (≈ 14:00–16:00) has PV.
2. **PV level.** 0.6 kW is above inflexible load plus the 15 W auxiliary in almost every top-up slot. The EV therefore takes the full surplus offer, and exactly the 3.75 Wh auxiliary reservation stays as PV that the legacy baseline let serve the grid-only slice. That puts δ at the cap in 2 650 steps.
3. **PV volume.** 1 752 kWh/a cannot cover 2 700 kWh/a of EV demand plus a 10 kWh departure reserve, so a grid top-up is needed on almost every day (329 days).
4. **EV connection.** Window 18:00–16:00 on all seven days, no workplace charging and 3.7 kW (B1 setup S8). The low power spreads each top-up over ≈ 8 quarter-hours, all of them in daylight.
5. **One weather year** (2019), not a 15-year mean.

In B1 the same EV setup (S8) ran on real PVGIS series:
- in winter and on cloudy days, PV in the last hours before 16:00 is below inflexible load, so δ_step = 0;
- on sunny days the surplus fills the car and no top-up is needed;
- result: 0.58 kWh/a mean and 0.86 kWh/a worst (HH-6).

The B3 golden case `ev-first-surplus-3roofs-undynamized` (same EV, stub PV with seasons and clouds, 10 kWp on 3 roofs) gives 0.64–0.99 kWh/a over 15 years, mean 0.81 kWh/a. That is in the B1 S8 range. The 9.97 kWh is therefore a property of the propagation fixture, not a model change. The test needs only δ > 0; it does not pin that value.

## B3 golden master

- **Location:** `apps/speicher-physik/src/lib/goldenMaster/`.
  - Cases: `goldenCases.ts`; runner: `runGoldenCase.ts`; tests: `*.golden.test.ts`; pinned output: `__golden__/*.json`.
  - Serialiser and PVGIS stub: `src/test/speicherGoldenMaster.ts`.
- **Pinned for each case:**
  - the complete `calculateSpeicherResult` output;
  - the PVGIS URLs actually requested;
  - the number of kernel calls;
  - the main kernel's per-weather-year results (baseline, PV, load in full; per-size rows as SHA-256);
  - for EV-first, the per-year audit: legacy Σmin(pv, load), corrected baseline, δ, grid-only volume.
- **Exactness:** numbers exact (shortest round-trip doubles; `-0`, NaN and ±∞ tagged); long numeric arrays as SHA-256 of the Float64 bytes.
- **PV path:** PV is not injected. A deterministic `fetch` stub answers PVGIS `seriescalc` and refuses every other URL. The production fetch, multi-roof sum, UTC→Berlin alignment, 29 Feb removal and 15-min expansion are inside the pinned path.

| Case | EV mode | Other coverage | EV-first δ (kWh/a) |
|---|---|---|---|
| `no-ev-dynamized-2roofs` | none | H25 dynamised, S + W roofs, 15 years | — |
| `unmanaged-ev-luftwasser` | Standardladen | Luft/Wasser, space heat only, 15 years | — |
| `ev-first-surplus-3roofs-undynamized` | EV-first PV-surplus | 3 roofs, undynamised H25, backup reserve 1.5 kWh, 15 years | 0.64–0.99, nonzero in 15/15 years |
| `storage-first-automatic-wasserwasser` | storage-first, automatic | Wasser/Wasser, 15 years, pvWeather captured | — |
| `storage-first-single-2years` | storage-first, single | years 2013/2019, departure 16:00 | — |
| `storage-first-three-2years` | storage-first, three | 2006/2020 | — |
| `robustness-inline-ev-first-wasserwasser-2years` | EV-first PV-surplus (commuter) | inline 27-household + Wasser/Wasser robustness, day profiles at 4 kWh | 0.0225 (2010), 0 (2019) |

**Stability:**
- two independent compare runs passed (7/7 each);
- a third full regeneration was byte-identical (`diff -r`);
- a one-ulp change in one baseline value made the test fail.

**Not covered:**
- `includeHorizontalSolar` (solar days are `not-requested` in every case);
- leap-year input handling beyond PVGIS 29 Feb removal;
- the HTTP route and persistence layer.

## Zero-storage baseline version and saved EV-first calculations

`BATTERY_MODEL_VERSION` is unchanged (`1.2.0`). A saved row's model version therefore does **not** show whether its 0 kWh baseline is legacy or corrected.

**Baseline versions** (proposed identifiers):
- `zero-storage-baseline/v1`: Σmin(PV, load) for every EV mode. This is the legacy rule for EV-first PV-surplus.
- `zero-storage-baseline/v2`: Σmin(PV, load − E_EV,grid-only) for EV-first PV-surplus. All other modes are unchanged; B2 showed they are bit-identical to v1.

**Persistence requirement for Speicherwert:**
- every Speicherwert result stores `zero_storage_baseline_version = "zero-storage-baseline/v2"` next to `battery_model_version`;
- every source check reads it.

**Identifying a legacy baseline in a saved SpeicherGrenze row:**

1. **EV-first** ⇔ `input.ev.enabled = true`, `input.ev.chargingStrategy = "pv-surplus"` and `input.ev.phaseMode` absent.
   - Cross-check with `result_snapshot.ev`. A contradiction fails explicitly.
2. **Not EV-first** (no EV, unmanaged, or storage-first with `phaseMode`): the baseline is unaffected. There is no recalculation for baseline reasons; the other source-version rules still apply.
3. **EV-first without a stored baseline marker:** legacy.
   - Since the marker change (2026-12-13, owner-approved), SpeicherGrenze writes `zero_storage_baseline_version = "zero-storage-baseline/v2"` into every new EV-first snapshot (top-level key of `result_snapshot`). The value comes from the kernel run that applied the grid-only rule (`PhysicalKernelResult.zeroStorageBaselineVersion`).
   - Older snapshots have no field and remain readable.
   - `created_at` cannot separate rows before and after deployment reliably, so the marker, not the date, decides.
4. **Unknown marker values** fail explicitly: `parseHistoricalSpeicherReport` returns `incompatible`, and the reuse gate throws.
   - A marker on a row that is not EV-first also throws.
   - EV-first input with contradictory `result_snapshot.ev` (missing, or with `phaseMode`) also throws.
5. **Implementation:** `packages/energy-simulation/src/zeroStorageBaseline.ts` (`readZeroStorageBaselineVersion`, `assessZeroStorageBaselineReuse`), moved there unchanged in B4. `apps/speicher-physik/src/lib/zeroStorageBaseline.ts` re-exports it.

**When a recalculation is required:**
- **A new SpeicherGrenze run is required** before Speicherwert accepts an EV-first source row without a `v2` marker.
- **The reason is consistency, not size.** δ is small (≤ 1 kWh/a in realistic setups), but the source report would show "Direktverbrauch ohne Speicher", the "ohne Speicher" autarky, Δ values and 0 kWh robustness figures that disagree with Speicherwert's own corrected baseline. It would also fail the B6 check that s = 1 reproduces the source means.
- **Recommended sizes are not affected.** The v3 DC-full-cycle sizing uses only battery rows, so the recommended technical and planning sizes of such rows stay valid. The recalculation is still required, so that one report pair never mixes two baseline rules.
- **Unknown marker values fail explicitly.**

**Expected number of affected rows:**
- The form cannot produce EV-first. `pv-surplus` and the mandatory `phaseMode` were introduced together (commit `1584e3b`, 2026-12-04; `evForm.ts` rejects a missing phase mode).
- EV-first rows can only come from direct `POST /api/calculate` requests.
- The owner can count them read-only:
  ```sql
  select count(*) from public.calculations
  where product_key = 'speicher_grenze'
    and (input->'ev'->>'enabled')::boolean is true
    and input->'ev'->>'chargingStrategy' = 'pv-surplus'
    and input->'ev'->'phaseMode' is null;
  ```
  Not run here: no production access.
