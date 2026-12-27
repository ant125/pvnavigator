# Evidence manifest: numerical investigations in the article "Physikalisches Speichermodell"

Scope: sections 13 (Numerische Validierung) and 14 (Sensitivitätsanalyse) of
`/methodik/physikalisches-speichermodell`, article version 1.4, and the evidence entries V1 to V3 of
section 16. Section 15 (Modellannahmen und Grenzen) is generated from production constants and has no
research evidence.

Status: curated documentation, written 2026-12-27. It records where every published quantitative claim
that comes from the owner's own numerical investigations was verified. It does not contain research data.
The research archive `research/battery-model-validation/` stays untracked and unpublished (CLAUDE.md §14);
the paths below are references to files on the owner's machine, not links.

Machine-checked: `apps/speicher-physik/src/lib/methodik/speichermodellValidation.ts` carries the claim ids
(`E-…`) of this file; `speichermodellValidation.test.ts` fails if an id used in the article is missing here.
The values of the figures and tables are constants in that file, so the article, the figures and the tests
read one source.

Conventions: "RB" = `research/battery-model-validation/REPORT.md`, "RR" = `RESERVE_REPORT.md`, "C250 table" =
`results/c250table.md`. Model versions are those of the investigated production kernel at the time:
1.2.0 (HEAD `b149a40`), 1.3.0 (working tree, 2026-12-26), 1.3.1 (working tree, 2026-12-27). Units: kWh unless
stated. ΔC* in kWh. "Rounding" is the rounding applied in the article.

## Internal studies (identifiers, not external sources)

| Id | Title | Date / period | Battery model | Main evidence |
|---|---|---|---|---|
| V1 | Numerische Grunduntersuchung und Sensitivitätsanalyse | 2026-12-26 | 1.2.0 | RB; `results/s00`–`s05`, `s02_sweeps_*`, `c250table.md` |
| V2 | Reserve-additive Dimensionierung und Reservenerhaltung | December 2026 | 1.2.0 and 1.3.0 | RR; `reserve_tables.md`; `s06`–`s08`; `s14_reserve_maintenance_unit.*`; `golden_audit/evfirst_audit.json` |
| V3 | Korrektur und abschließende Prüfung der Ladebegrenzung | December 2026 | 1.3.1 | `s16_boundary_1_3_1.*`; `s17_compare_m131.*`; `golden_audit/dump_m131.json` |

## Section 13: Numerische Validierung

| Claim id | Published claim | Study, model | Evidence (file, field) | Scenario / scope | Unit, rounding | Result of the check |
|---|---|---|---|---|---|---|
| E-13-01 | Methods used: analytic single intervals, full weather years, independent reference implementations, systematic parameter comparisons (no number) | V1–V3 | `s01_steps.*`, `s14_reference.ts`, `s16_boundary_1_3_1.ts`, `s02_sweeps_*` | all | – | Confirmed by the scripts. |
| E-13-02 | Reference scenarios A–E: PV 5/10/10/10/12 kWp; S, S, S, S, E/W; household 3000/4500/4500/4500/4500 kWh/a; additional loads none / none / heat pump / EV unmanaged / heat pump + EV storage-first | V1, 1.2.0 | RB §0 scenario table (E = scenario "E" with EV, PV-Überschussladen mit Bedarfsabsicherung) | A–E | kWp, kWh/a, exact | Confirmed. |
| E-13-03 | Heat pump 3000 kWh/a; EV 15 000 km/a, 18 kWh/100 km, 60 kWh battery, 11 kW wallbox, workplace charging 80 kWh/month | V1, 1.2.0 | RB §0 ("Luft/Wasser heat pump 3000 kWh", commuter EV) | C, D, E | exact | Confirmed. |
| E-13-04 | Balance error ε_i is zero up to numerical rounding (definition) | V1–V3 | RB §1 (annual ≤ 1.1e-9), `s17` `maxAbsKernelBalanceKwh` (1.0e-9 for the 20 production runs, 1.3.1) | all | kWh; no number published | Confirmed; the article gives the definition only. |
| E-13-05 | Version table: 1.2.0 basic consistency, power, efficiencies, self-discharge, aux, annual boundary, original reserve; 1.3.0 reserve maintenance and grid balance; 1.3.1 charge-limit correction | V1–V3 | RB (1.2.0), `s14`, `s08` (1.3.0), `s16`, `s17` (1.3.1) | – | text | Confirmed. |
| E-13-06 | 96 additional system configurations without reserve; no non-monotonic n_DC curve; no multiple crossing of 250 | V1, 1.2.0 | `results/s04.log` ("grid: 96 cases; non-monotonic 0; >1 crossing of 250 0"), `s04_monotonicity.json` `search.total/nonMono/multi`; RB §4 | grid search | count, exact | Confirmed: total 96, nonMono 0, multi 0. |
| E-13-07 | PV 4–15 kWp, household 2000–6000 kWh/a, combinations with heat pump and EV | V1, 1.2.0 | `s04_monotonicity.ts` lines 41–43: kWp ∈ {4, 6, 8, 10, 12, 15}, household ∈ {2000, 3000, 4500, 6000}, load ∈ {HH, HH+WP, HH+EV 11 kW, HH+WP+EV 11 kW} = 6·4·4 = 96 | grid | exact | Confirmed. |
| E-13-08 | 242 individual checks of the reserve maintenance, all passed | V2, 1.3.0 | `results/s14_reserve_maintenance_unit.json` `checks`: 242 entries, all `ok: true`; reference `s14_reference.ts` (clean-room) | synthetic deterministic profiles and closed-form cases (not historical years) | count, exact | Confirmed: 242 of 242. The listed categories (isolated reserve, no PV, PV + grid, limited charge power, reduced effective capacity, unreachable reserve, self-discharge off, ledger) all occur in the check names. |
| E-13-09 | 420 combinations of weather year and capacity of an additional reference case with R = 1.5 kWh | V2, 1.3.0 | `golden_audit/evfirst_audit.json`: `rows` 420, `R` 1.5; 15 years × 28 sizes (3–30 kWh) = 420; test `golden_audit/evfirst.audit.test.ts` | golden-master case "EV-first, 3 roofs" (not one of A–E) | count, exact | Confirmed. |
| E-13-10 | Independent reference agrees with production up to 2.6 × 10⁻¹¹ kWh | V2, 1.3.0 | `golden_audit/evfirst_audit.json` `refMaxAbsDiffKwh` = 2.6147972675971687e-11 (worst: charged incl. PV→reserve, year 2016, C = 30) | same | kWh, 2 significant digits | Confirmed. |
| E-13-11 | 450 complete annual runs; matrix: 5 systems (A, B, C, D, E without EV) × 15 years × 3 capacities (5, 10, 15) × 2 reserves (0, 2) | V3, 1.3.1 | `results/s16_boundary_1_3_1.json`: `rows` 450, `sizes` [5,10,15], `reserves` [0,2], 15 years, ids A, B, C, D, E0, `violations` 0 | see matrix | count, exact | Confirmed. |
| E-13-12 | Largest deviation within single intervals 2.1 × 10⁻¹³ kWh (production vs clean-room 1.3.1 reference) | V3, 1.3.1 | `s16` max over rows of `refMaxSocDiff` = 2.113864638886298e-13 (maximum over all steps of the difference of the internal energy content, kWh) | 450 runs | kWh, 2 significant digits | Confirmed. The quantity is the difference of the stored energy per step. |
| E-13-13 | Maximum annual balance error in a supplementary regression of the reference cases 8.8 × 10⁻¹⁰ kWh | V3, 1.3.1 | `golden_audit/dump_m131.json`: maximum over 1854 `energyBalanceErrorKwh`-type fields of the 7 golden-master cases = 8.75546968259755e-10 | golden-master regression cases | kWh, 2 significant digits | Confirmed for this regression. Note: the 20 production runs of E-13-14 reach 1.0e-9 kWh (`s17` balance); the article states 8.8e-10 only for the golden-master regression. |
| E-13-14 | 20 comparison configurations (5 scenarios × reserves 0, 1.5, 2, 3 kWh) comparing 1.3.0 and 1.3.1 | V3 | `results/s17_compare_m131.json`: 20 entries (keys A:0 … E:3) | A–E | count, exact | Confirmed. |
| E-13-15 | No change of technical limit or recommended initial capacity in any of the 20 configurations | V3 | `s17` `sizing.same` = true for all 20; `c250.thresholdSetUnchanged` = true for all 20 | A–E | exact | Confirmed. |
| E-13-16 | Table: technical limit A 4, B 7, C 9, D 10, E 8; initial capacity (R = 0 / 1.5 / 2 / 3): A 5/7/8/9, B 9/11/12/13, C 12/14/14/15, D 13/15/15/17, E 10/12/13/14 | V3, 1.3.1 (identical in 1.3.0) | `s17` `sizing.after` [technical, planning, status] for the 20 keys; same values in RR §3.1 (columns "C1") | A–E | integer kWh, exact | Confirmed for all 20 cells (all 20 status "selected"). |
| E-13-17 | Maximum change of the mean annual DC cycle count due to the correction about 0.011 per year | V3 | `s17` max over the 20 entries of `c250.maxCycDelta` = 0.010838598982189751 (largest in C:2) | whole capacity series of each configuration | cycles/a, rounded to 0.001 | Confirmed (0.0108 → 0.011). |

## Section 14: Sensitivitätsanalyse

| Claim id | Published claim | Study, model | Evidence (file, field) | Scenario / scope | Unit, rounding | Result of the check |
|---|---|---|---|---|---|---|
| E-14-01 | Basic systematic parameter study with battery model 1.2.0; list of investigated parameters | V1, 1.2.0 | RB header and §§3–9; `s02_sweeps_*` | A–E | text | Confirmed. |
| E-14-02 | C* by linear interpolation between neighbouring capacities, n₁ ≥ 250 > n₂; discrete grid 1 kWh | V1 | `c250table.mjs` function `cStar` (a.nDc ≥ 250 and b.nDc < 250: size + (a.nDc − 250)/(a.nDc − b.nDc)); sizes 3–30 step 1 | – | formula | Confirmed. |
| E-14-03 | Efficiency sets: reference 98 %/99 %, B 96 %/√0.96, C 94 %/√0.94; round trip 94.13 %, 88.47 %, 83.06 %; ΔC* −0.20 … +0.15; A–D unchanged | V1, 1.2.0 | C250 table, family "§6 efficiency" (all rows); RB §5 | A–E | %, 2 decimals; kWh, 2 decimals | Confirmed. Round trips are recomputed in the article from the parameter products: 0.98·0.99·0.99·0.98 = 0.9413, 0.96³ = 0.884736, 0.94³ = 0.830584. The earlier written values 0.849 and 0.781 in the research report were wrong (corrected there on 2026-12-26; the simulations used the stated parameters). |
| E-14-04 | Scenario E: 8 → 7 kWh in several variants; reference n(8) ≈ 251.4 | V1 | C250 table rows B, C, B charge only, C charge only (E: 7/9); RB main table (n_DC(8) = 251.4) | E | kWh; cycles 1 decimal | Confirmed. |
| E-14-05 | Four alternative power models; for most combinations |ΔC*| within 0.25 kWh | V1 | C250 table, family "§5 power" rows B, C, D, E | A–E | kWh, 2 decimals | Confirmed: largest other value −0.25 (scenario C, constant 2.5 kW). |
| E-14-06 | Scenario D, constant 2.5 kW: C* −1.13 kWh, limit 10 → 9 kWh; cause: night EV load at the power limit | V1 | C250 table "§5 power D 2.5 kW" D: 9/12 (C* = 9.18, Δ −1.13); RB §4 | D | kWh | Confirmed (the cause statement is the research report's explanation). |
| E-14-07 | Auxiliary power 0/15/60 W: A 4/4/5, B 7/7/8, C 9/9/10, D 10/10/10, E 7/8/8; ΔC* −0.20 … +0.60 (tested 0, 5, 15, 30, 60 W) | V1, 1.2.0 | C250 table, family "§7 auxiliary"; RB §6 | A–E, no reserve | integer kWh; ΔC* 2 decimals | Confirmed. 5 W and 30 W values exist in the table but are not shown in the article. |
| E-14-08 | Self-discharge 0, 0.5, 1, 2 %/month: limit unchanged, |ΔC*| < 0.01; annual loss 0.2–0.9 kWh at the technical limits | V1 | C250 table family "§8 self-discharge" (Δ ±0.00); RB §7 (0.2–0.9 kWh/a) | A–E | kWh | Confirmed. |
| E-14-09 | Topology (η_PV-inverter 0.96, 0.97, 0.98): ΔC* +0.02 … +0.12; limit unchanged | V1 | C250 table family "§9 topology C" | A–E | kWh, 2 decimals | Confirmed. |
| E-14-10 | Cyclic initialisation: limit unchanged, ΔC* ≤ 0.03; largest change of annual self-consumption about 5.7 kWh | V1 | RB §9 and main table; `results/s03_boundary_ev.json` `boundary.*.perYear[].cyclic`: max `dEigenverbrauch` 5.7 (D, 13 kWh), max `dNdc` 0.304 at the technical limit (D) | A–E | kWh | Confirmed for the limit and the 5.7 kWh. ΔC* ≤ 0.03 is stated in RB §9 and not tabulated in a result file; it is consistent with the stored Δn_DC ≤ 0.30 at the technical limit and slopes of 10–30 cycles/kWh. |
| E-14-11 | Summary table and Abbildung 13 (ranges, bounds, outlier −1.13) | V1 | aggregation of E-14-03 to E-14-10 | – | kWh | Confirmed. Bounds (±0.25, ±0.03, < 0.01) are drawn as envelopes, not as observed extremes. |
| E-14-12 | Original criterion with reserves 1.5/2/3 kWh: no technical limit in 14 of 15 configurations (only D at 1.5 kWh: 7 kWh) | V1, V2, 1.2.0 | RB main table and §8 (reserve sweep); RR §3.1 column "A" | A–E × 3 reserves | count, exact | Confirmed: 1 of 15 with a limit. |
| E-14-13 | Reserve-additive dimensioning: limit determined in 15 of 15 | V2, 1.2.0 and 1.3.0 | RR §3.1 (C1, all 15); `s17` `sizing.before` (1.3.0) status "selected" for all 15 reserve cases | A–E × 3 reserves | count, exact | Confirmed. |
| E-14-14 | Scenario E, 8 kWh: annual DC cycles about 237–262, mean about 251.4; 5 of 15 weather years below 250 | V1, 1.2.0 | `results/s03_boundary_ev.json` `boundary.E["reserve 0 %"].perYear["8 kWh"][].nDc`: min 237.12, max 262.21, mean 251.404, 5 values < 250 | E | cycles/a, integers for min and max, 1 decimal for the mean | Confirmed. Only min, max and mean are drawn; no per-year series is published. |

## Deviations and notes

1. **No unverifiable approved figure.** Every quantitative claim of sections 13 and 14 was traced to the
   original results. The only claim without a stored numeric result is ΔC* ≤ 0.03 for the cyclic
   initialisation (E-14-10): it is stated in the research report and consistent with the stored per-year
   data, but no result file tabulates it.
2. **Corrected round trips.** The article uses 88.47 % and 83.06 % (0.96³ and 0.94³). The research report
   originally printed 0.849 and 0.781; the parameters used in the simulations were correct.
3. **Different maxima of the balance error.** 8.8 × 10⁻¹⁰ kWh (E-13-13) is the maximum of the golden-master
   regression only. The 20 production runs of the 1.3.0/1.3.1 comparison reach 1.0 × 10⁻⁹ kWh, the 1.2.0
   sweeps are quoted in RB §1 as ≤ 1.1 × 10⁻⁹ kWh. The article does not claim a global maximum.
4. **Data basis of the 242 checks.** They run on deterministic synthetic profiles and closed-form cases, not
   on historical weather years (E-13-08). The article does not state otherwise.
5. **Reference case of the 420 combinations.** It is the golden-master case "EV-first, 3 roofs" with reserve
   1.5 kWh (E-13-09), not one of the scenarios A–E.
6. **Study dates.** V1 carries the date 26 December 2026 (header of the research report). V2 and V3 are given
   as "Dezember 2026" (period) as specified by the owner; the result files are dated 26–27 December 2026.
7. **Not published.** Raw research archives, scripts and result files are not part of this repository state.
   The article does not call V1–V3 publications and gives no DOI or external URL for them.
