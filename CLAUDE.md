# CLAUDE.md — PVNAVIGATOR_

Persistent instructions for Claude Code in this repository. Current code and verified
documentation define the project state. Never present planned features as implemented.

## 1. Identity

- **PVNAVIGATOR_** — engineering platform for analysing, modelling and planning PV systems
  and home energy systems.
- **SpeicherGrenze** (`apps/speicher-physik`, speichergrenze.pvnavigator.de) — scientifically grounded
  tool that determines the physical limits of useful battery storage sizing.
- User-visible brand spellings are exactly `PVNAVIGATOR_`, `SPEICHERGRENZE`, `SPEICHERWERT`,
  `RENDITEGUIDE`
  (see `.cursor/rules/branding.mdc`; `.cursor/` is gitignored). Owner-approved exceptions
  (2026-12-17): the Hub account link labels „Speicherwert-Bericht öffnen“ and
  „Speichergrenze-Bericht öffnen“ (`OPEN_REPORT_LABEL` in `apps/pvnavigator-web`). Do not
  change them to capitals. Never rename domains, routes, files, DB objects,
  identifiers, env vars or Stripe/Supabase config to match brand spelling.
- Principles: physical correctness, scientific grounding, transparent and reproducible
  (deterministic) calculations, physics separated from economics, no hidden assumptions.

## 2. Roles

- The project owner makes final decisions on architecture, physics model, features and releases.
- ChatGPT is used for research, methodology analysis and specs; other AI agents may audit
  Claude's output independently.
- Claude Code: repository analysis, technical audits, development, bug fixes, tests,
  calculation-consistency checks, technical documentation.
- Do not assume existing (incl. AI-written) code is correct. Do not automatically agree with
  the owner or another AI: when you find a technical contradiction, state it with evidence.

## 3. Sources of truth

| Topic | Authoritative location |
|---|---|
| Architecture canon | `docs/ARCHITECTURE.md` (root `ARCHITECTURE.md` only points there) |
| Implemented physics (internal spec) | `docs/internal/speicher-physics-model.md` |
| Public methodology | `/methodik` → `apps/speicher-physik/src/app/(speicher)/methodik/_articles/*.tsx` |
| Official sources registry | `packages/pv-methodology/src/registry.ts` (`@pv-methodology/registry`) |
| DB schema / RLS | `supabase/migrations/`, SQL checks in `supabase/tests/`, rollout `supabase/README.md` |
| Deployment layout | `docs/deploy.md` |
| Cursor rules (still binding) | `.cursor/rules/{branding,methodology-registry,single-source-of-truth}.mdc` |

`docs/physics-model.md` is superseded (former public methodology). Production code defines
what is actually implemented, not whether it is scientifically or physically correct; any
mismatch between code and docs is a defect to audit.
`research/` holds investigation scripts and audit reports (`PRUEFBERICHT.md`), not production code.

## 4. Architecture

npm workspaces monorepo (`apps/*`, `packages/*`), Next.js 16 apps, TypeScript, Vitest.

- `apps/speicher-physik` — SpeicherGrenze (free, physics only, no economics/pricing). Routes:
  `/calculate`, `POST /api/calculate`, `/result/[id]`, `/methodik`, `/methodik/referenz`.
  Orchestration: `src/lib/calculateSpeicherResult.ts` (calls `prepareScenario` /
  `runScenarioKernel`); PDF: `src/pdf/` (`@react-pdf/renderer`, `buildDisplayModel.ts`,
  `reportDocument.tsx`). Load assembly lives in `packages/energy-simulation`; the app paths
  `src/load/{merge,heatpump,resolveHeatPumpLoadComponent,resolveEvLoadComponent}.ts` and
  `src/lib/{householdLoadPipeline,toPVGISAspect,zeroStorageBaseline}.ts` are re-exports only.
  `src/lib/multiYearSimulation.ts` re-exports too, but keeps `server-only` and the
  `PVGIS_ROOF_FETCH_CONCURRENCY` env read. Change the package, not the re-exports.
- `apps/pvnavigator-web` — hub/portal, auth UI, `/konto`, `/admin`. No physics imports.
  Default account page is `/konto/berechnungen` (`/konto` only redirects, `src/lib/kontoRedirect.ts`).
  Account pages (`/konto*`, `/feedback*`) use their own chrome (`src/components/chrome/`,
  styles scoped in `src/app/account.css`); the homepage `/` has its own unframed chrome in the
  same family (`HomeHeader`/`HomeFooter`, `src/app/home.css`), all other pages keep
  `SiteHeader`/`SiteFooter`. Both Hub footers take their links from `chrome/footerLinks.ts`. Saved SPEICHERWERT evaluations and the source check
  are listed there only when `ACCOUNT_SPEICHERWERT_ENABLED=1` (server-only; needs migration
  `20261217120000`, applied to production 2026-12-22; flag set to `1` in Production since 2026-12-22; `src/lib/speicherwertSummaries.ts`;
  release order and status `docs/deploy.md`).
- `apps/speicherwert` — financial storage benefit app, live at speicherwert.pvnavigator.de
  (own Vercel project, Production Branch `feat/speicherwert` for now; status: `docs/deploy.md`).
  Shared-session reader, sign-in on the Hub.
  User-visible product name `SPEICHERWERT` (`branding.mdc`). Results page with labelled sample
  data at `/beispiel` (local review only: `next dev` or `SPEICHERWERT_SAMPLE_REPORT=1`, else 404;
  not linked). `/` is the public product landing page (Solar Intelligence design, `src/landing/solar`, route group
  `apps/speicherwert/src/app/(landing)`; no saved data in the page content, the real session only in the header account
  block; demo and process animation read the frozen reference dataset
  `src/landing/solar/reference/referenceDataset.json` (anonymous reference system, battery model 1.3.1; regenerate only with
  `research/speicherwert-landing-reference/generate.ts`, `--check` verifies byte-identical reproduction; euro amounts come
  from `@energy-economics/core` in the browser, no physics there); the hero is typography only (owner decision 2026-12-27, no illustration; the earlier 3D hero was removed, the standalone animation project stays outside the repository); the price section is a disabled preliminary concept). All other pages live in the route group `(app)`. B11 calculation flow: `/berechnung` is the start page (existing calculation or new
  system; source list and check in `src/server/sourceList.ts`, needs migration
  `20261216120000`), `/berechnung/[calculationId]` runs the job via `/api/jobs*`
  (`src/server/`, `src/calculation/`); off unless `SPEICHERWERT_CALCULATION_ENABLED=1` (404 by
  default) and refused while the server readiness check fails. A saved evaluation reopens
  read-only at `/berechnung/[id]?auftrag=<job>&bewertung=<pricing>` (`src/server/savedResult.ts`;
  no readiness/source check, no computation or write; spec §8f). The block simulation runs in a
  worker thread (`src/server/blockWorker/`, bundled by `scripts/build-block-worker.mjs` before
  `next dev`/`next build`); database access and the lease stay in the main thread.
- `apps/speicher-wirtschaft` (economics), `apps/pvshadow` (geometry) — not published.
- `packages/pv-core` — physical kernel: battery, 15-min grid, `physicalKernel.ts`, power limits.
- `packages/energy-simulation` (`@energy-simulation/core`) — shared scenario preparation:
  PVGIS multi-roof loading, H25/heat-pump/EV load assembly, EV strategy wiring, kernel call
  (`prepareScenario`, `runScenarioKernel`), zero-storage baseline marker and reuse gate.
  Also the operating-year simulation and meter ledger for Speicherwert and the PV weather codec
  (`/pvWeather`). Used by SpeicherGrenze; basis for Speicherwert (spec:
  `docs/internal/speicherwert-model.md`).
- `packages/energy-economics` (`@energy-economics/core`) — Speicherwert price path and cumulative
  benefit from meter flows; no physics imports.
- `packages/speicherwert-store` (`@speicherwert/store`) — server-only Speicherwert job persistence
  (ledger codec/validation, RPC wrappers, job flow). Writes only via service role + session-verified
  user id. B11 groundwork: unfinished jobs pinned to a simulation build id (`restart-required`
  otherwise), completed jobs reused across builds when source/inputs/model versions match,
  sequential leased blocks (`runNextJobBlock`; writes need an unexpired lease on the DB clock),
  one heavy simulation per instance, cross-build comparison (1e-6 kWh/EUR), rollout readiness
  check (`checkSpeicherwertReadiness`). Migrations in production since 2026-12-15; used by the B11 flow of `apps/speicherwert` (CPU part
  `computeLedgerBlock`, exported as `@speicherwert/store/compute`, runs there in a worker thread).
- `packages/pvgis-adapter` — PVGIS fetch/normalisation, UTC→Berlin alignment, raw-data validation.
- `packages/bdew-profile` — BDEW H25 quarter-hour profile and dynamisation (H0 legacy).
- `packages/ev-profile`, `packages/heatpump-profile` — EV and measured heat-pump load models.
- `packages/geocoding`, `packages/pv-access`, `packages/auth-session` — address, access rules, auth cookies.

Rules:
- Physics, aggregations, parsers and data adapters belong in `packages/`. Apps contain UI,
  server-side orchestration, validation and result storage. Do not add new calculation
  logic to apps and do not duplicate formulas across layers.
- Kernel time step is 15 minutes (35 040 steps per non-leap year); PVGIS hourly data is expanded.
- Load Profile Scaling Principle: the user's annual kWh sets energy volume; the profile sets
  only the temporal shape.
- UI, charts and PDF display model results; they must not recompute them independently.
- Account, SPEICHERGRENZE (every page except the start page `/`, incl. `/methodik*`) and
  SPEICHERWERT share one page frame, header and footer layout. Reference:
  `apps/speicher-physik/src/app/(speicher)/components/SpeicherShell.tsx`; change it together with
  `AccountHeader.tsx`/`AccountFooter.tsx`/`account.css` and `HomeHeader.tsx`/`home.css` (Hub) and `app/(app)/layout.tsx`/`SessionBar.tsx`
  (Speicherwert). Links to the Methodik from other apps use `getMethodikUrl()` (`@pv-auth/session`).
  **Exception (owner decision 2026-12-27):** the SPEICHERWERT landing page `/` (route group `(landing)`) has its own
  root layout, header, footer and styles (`landing.css`, Manrope/DM Mono) and does not use the shared frame. The
  two root layouts are separate documents, so moving between them is a full page load. Keep landing styles out of
  `(app)` and application tokens out of the landing page (guarded by `landing/solar/isolation.test.ts`).
- Stored reports are historical snapshots (`result_schema_version`); reopening never reruns physics.
- New engineering constants/assumptions require a registry entry in `@pv-methodology/registry`
  before becoming production logic. Never hardcode official source URLs in apps, docs or PDFs.
- No large refactors inside a local bug fix.

## 5. Commands (verified 2026-12-24)

```bash
npm install
npm run dev:speicher-physik          # port 3001; dev:hub → port 3000; dev:speicherwert → port 3002
npm test --workspace=apps/speicher-physik      # ~2 min, 141 files, deterministic (no network)
npm run test:live --workspace=apps/speicher-physik   # live PVGIS tests only (PVGIS_LIVE=1)
npm test --workspace=apps/pvnavigator-web
npm test --workspace=apps/speicherwert
npm test --workspace=apps/pvshadow
npm test --workspace=packages/pv-core          # same for pvgis-adapter, bdew-profile,
                                               # ev-profile, heatpump-profile, geocoding,
                                               # pv-access, auth-session, energy-simulation,
                                               # energy-economics, speicherwert-store
npm run build:speicher-physik        # Next.js production build
npm run lint --workspace=apps/speicher-physik
npx tsc --noEmit -p apps/speicher-physik
```

- There is no root `test` script; `packages/pv-methodology` has no tests.
- **Test tiers.** Complete coverage needs all three:
  1. *Deterministic regression:* `npm test` in every workspace listed above. No external network: PVGIS,
     geocoding and Stripe are stubbed or injected. Some files also need the local Supabase stack
     (see the baseline below); they fail, not skip, when it is down.
  2. *Live PVGIS integration:* `npm run test:live --workspace=apps/speicher-physik` runs only
     `src/lib/*.live.test.ts` (`solarDaysReference.live.test.ts`, `yearSeriesPvgis.live.test.ts`)
     with `PVGIS_LIVE=1`. Without that value both files are skipped in `npm test`. When enabled,
     an unreachable PVGIS fails the run. Neither file touches a database or needs
     `.env.development.local`.
  3. *Local reference report:* `SOLAR_LOCAL_REPORT=1 npx vitest run src/lib/solarDaysLocalReport.test.ts`
     in `apps/speicher-physik`. It calls live PVGIS and writes a report to the local Supabase,
     which it does not delete.
- Dated baseline (2026-12-24, working tree on top of `3fe7a5d`, Node 25.2.1), not a permanent
  assumption — re-check when it matters. `npm test` per workspace, all exit **0**, 269 files,
  1 923 tests (1 920 passed, 3 skipped): pvnavigator-web 344 (52 files, ~8 s); speicher-physik
  902 passed, 3 skipped (141 files, ~127 s, no unhandled errors; skipped = the two `*.live.test.ts`
  files + `solarDaysLocalReport`); speicherwert 95 (19 files); speicherwert-store 75 (6 files,
  ~58 s); pv-core 81, auth-session 74, energy-simulation 28, energy-economics 16, pvgis-adapter 71,
  bdew-profile 88, ev-profile 59, heatpump-profile 46, geocoding 27, pv-access 14 — none skipped.
  (2026-12-23 speicher-physik exited **1**: its 2 live-network tests failed while PVGIS redirected
  to JRC's "temporary unavailability" page; they are now tier 2.) `test:live` was **not** run
  against PVGIS on 2026-12-24 because PVGIS still redirected (302) to that page; with PVGIS
  unreachable it runs both tests and exits **1** with both failed (checked through a refused
  local proxy); without `PVGIS_LIVE=1` both are skipped. Several tests need
  the local Supabase stack at `127.0.0.1:54321` (read from `.env.development.local`, refused for
  any other URL) and write test rows there: speicher-physik `*Persistence.test.ts`,
  speicherwert-store `localSupabase.test.ts`. `tsc --noEmit` **0** errors for all three apps and
  `packages/pvgis-adapter`. ESLint 0 errors; warnings: speicher-physik 6 (3 `<img>` hints in
  `SystemScene.tsx`, the intentional `_presentation`/`_display` rest omissions in
  `historicalSpeicherReport.test.ts`, `BASE_REPORT_SOURCE_IDS` used as a type), speicherwert 0,
  pvnavigator-web 1 (`_accessTier` placeholder); generated and local folders are ignored in the
  root `eslint.config.mjs`. `next build` exit **0** for all three apps (2026-12-24).
  Builds run in an isolated copy of the working tree (dev servers keep running) with `.env*`
  excluded, a clean environment (`env -i`, only `HOME`/`PATH`) and inert
  `NEXT_PUBLIC_SUPABASE_URL` (`http://127.0.0.1:9`)/`NEXT_PUBLIC_SUPABASE_ANON_KEY` placeholders;
  no Supabase service key or Stripe key is present, so no production database or billing
  contact. In the copy, absolute workspace symlinks in `node_modules` (`@pv-auth/session`,
  `@heatpump-profile/loader`, `@ev-profile/loader`, `@geocoding/core`) must be made relative,
  or Turbopack cannot resolve them. Caveat: a stale `apps/*/.next/types/validator.ts` from an
  earlier build can make `tsc` fail on a removed route until the next `next build` regenerates
  it (generated, untracked).
- **Resolved (Batch H):** the former `[vitest-worker]: Timeout calling "onTaskUpdate"` came from
  `src/lib/wwDeferredH25Fix.test.ts` running ~90 s without an event-loop macrotask turn, so
  birpc's 60 s reply timeout expired. Fix is test-only: the file yields via `setImmediate` in the
  report-only hooks `onProgress` / `onProfileComplete` and between long calls. **Rule for new long
  tests:** any test whose CPU-bound work can exceed ~60 s without awaiting a timer/IO must yield
  the same way. **Remaining safety margin:** the longest unbroken stretch is ~26 s (main physics
  sweep, no hook inside it), so a machine >2× slower could still hit the RPC timeout.
- **Release hygiene (Batch I):** `jsdom` (`^29.1.1`, resolved 29.1.1) is now a devDependency of
  pvnavigator-web. The temporary visual-review page `day-chart-qa` was moved out of the routing
  tree to `apps/speicher-physik/design-handoff/day-chart-qa/` (gitignored, kept locally); it is
  absent from the build routes and manifests. Do not place QA pages under `src/app/`.
- **Still open:** `data/wpuq/cohort.meta.json` `source` text differs from what the pack script
  emits (data files are byte-identical; origin unverified).
- **Still open (2026-12-24):** the year calendar (`YearDayCalendar.tsx`) is not a complete ARIA
  grid: its day cells are `<button role="gridcell">` with `aria-selected`, without `role="row"`
  wrappers, and `gridcell` is not an allowed role on a native button. A fix needs a markup
  restructure (rows, roving focus) and was not made.
- **Heat-pump consumption (2026-12-25):** an enabled heat pump needs a finite consumption above
  zero (`src/app/(speicher)/utils/heatPumpConsumption.ts`, shared by the form,
  `POST /api/calculate` and `runHouseholdCalculation`; the API answers 400 before any
  database, geocoding or PVGIS call). Before, only the form checked it and the scenario
  silently left the heat pump out. The report's „Gesamtverbrauch“
  (`src/lib/reportConsumptionTotal.ts`) shows „—“ instead of counting a missing household or
  required heat-pump value as zero; stored reports are not rewritten.
- **Deferred owner decisions (2026-12-24):** provenance of the high-precision reference
  coordinates in the solar-days tests (unresolved; do not change them or their expected
  values); Yandex Disk synchronisation and secret management; research files and datasets;
  the tracked `apps/speicher-physik/.tmp-hp-ui/` screenshots; RENDITEGUIDE mentions on the
  paused tariff pages (`TariffGrid.tsx`, `PaymentConfirmation.tsx`); moving
  `deriveSpeicherBusinessMetrics` (result logic in the app) into a package.
- **Resolved (2026-12-24):** the 11 standalone `tsc` errors of `packages/pvgis-adapter` came from
  its own `tsconfig.json` (CommonJS mode under `NodeNext`, ES2020 lib, unused `rootDir`). It now
  uses `lib: ES2023`, `module: ESNext`, `moduleResolution: Bundler`, `noEmit`; `target` stays
  ES2020 so class-field compilation is unchanged. The SPEICHERWERT block-worker bundle is
  byte-identical before and after.
- **Browser verification:** the repo has no browser-test tooling; component tests use jsdom.
  Checked in a real browser (2026-12-22): the Hub homepage in headless Chrome (local and
  production: product and Methodik links, signed-in and signed-out header, no horizontal overflow
  at 1440 and 390 px), and the account-reports flow by the owner in Chrome on production (saved
  evaluation after refresh and sign-in return, both report links in Meine Berechnungen). Other
  2026-12 UI changes are verified with jsdom only.
- Do not fix pre-existing failures outside the current task, but never introduce or ignore new
  ones; separate pre-existing from new failures in reports.
- Verification scope: documentation-only changes need document review and `git diff`, not
  builds or full suites. Local changes get targeted tests. Critical calculation changes get the
  full app suite plus affected packages' suites. Do not repeat expensive checks without a
  technical reason.

## 6. Workflow

For anything touching calculations, data or methodology:
Investigation → Technical audit → Scientific validation → Proposal → **Owner approval** →
Implementation → Testing → Independent-review package → Documentation.

- Approval: an explicit implementation instruction from the owner approves exactly the
  changes it names; do not ask again for them. Any additional change to physics,
  methodology, architecture or task scope needs separate approval.
- Never merge bug discovery and bug fixing into one uncontrolled step.
- If the task is an audit, investigation or analysis, do not modify source code without
  separate permission.
- Pure UI changes that do not affect calculations, data or methodology may use a shortened flow.

### Audit before modification

Establish: input sources, units, data path, formulas, assumptions/coefficients, module
boundaries, actual behaviour, error handling, effects on dependent results, and doc/code
agreement. Cite file, function and line for every significant finding. Classify each as:
confirmed bug · potential issue · scientifically unfounded assumption · architectural flaw ·
possible improvement · open research question.

## 7. Physical model protection

Without explicit owner approval, do not change: physics formulas; equipment efficiencies;
energy losses; battery parameters; charge/discharge logic; SoC limits and reserve
(Notstromreserve); usable capacity bounds; AC/DC conversion; inverter (Wechselrichter) logic;
equivalent full cycle calculation; load profiles; EV models; heat-pump models; PV generation
logic; SpeicherGrenze sizing criteria (`src/lib/speicherRecommendation.ts`).

Even for an "obvious" improvement: explain the problem, propose the fix, assess consequences,
wait for approval. Never change expected test values only to make tests pass.

## 8. Energy conservation and numerical integrity

- Energy must neither appear nor vanish without a physical cause; balances must close
  annually and per time step.
- Check: power vs. energy (kW vs. kWh per Δt), time-step correctness, units, AC/DC boundary
  consistency, double counting of generation/consumption/losses (incl. EV storage-first
  charging), standby consumption, charge/discharge power limits, SoC bounds, rounding,
  numerical stability.
- Verify consistency across kernel → API → UI → charts → PDF.

## 9. No silent failures

- Forbidden: silent zero-fill, unjustified fallback values, swallowed exceptions, ignoring
  missing intervals, hidden input corrections, returning a plausible result after a failure.
- Zero generation and missing data are different states.
- If a reliable calculation is impossible, fail explicitly with a clear error.

## 10. Scientific methodology

- Preferred sources (not exhaustive): JRC/PVGIS, HTW Berlin, Fraunhofer ISE,
  Verbraucherzentrale, peer-reviewed papers, applicable standards, manufacturer documentation.
- For each significant claim record where possible: author/organisation, title, date,
  version, URL/DOI, page/section/formula, scope of validity, assumptions.
- Never invent sources, links, quotes or results. Mark unverifiable claims explicitly.
- Distinguish: physical law · validated method · empirical relation · engineering assumption ·
  recommendation · economic criterion. Never present a guideline as a universal physical limit.

## 11. Testing

- Test physically meaningful properties (energy balance, bounds), not just current output.
  Assert monotonicity only where it is mathematically or physically justified. Test count
  and passing tests do not prove model validity; check physical assumptions against
  scientific evidence.
- Use as appropriate: unit, integration, regression, boundary, property-based, energy-balance, E2E.
- Relevant scenarios: no PV; no battery / 0 kWh; empty and full battery; zero and high load;
  high generation; winter/summer; different orientations and multiple roof surfaces; BEV/PHEV;
  heat pump (Luft/Wasser, Wasser/Wasser); combined loads; invalid/incomplete input; full year;
  leap years and DST.
- Never claim tests, typecheck or build passed unless actually run in this session.

## 12. Documentation (Methodik)

- Methodik is technical/scientific documentation, not marketing. Public text in German.
- Before writing: read the code, existing methodology, formulas and sources; list
  doc/code discrepancies. Document only the confirmed implementation (purpose, physics,
  formulas, variables + units, inputs/outputs, assumptions, limits, scope, sources, validation).
- Bugs found while documenting are reported separately, never silently fixed or hidden.

## 13. UI and PDF

- Keep the existing design system, component consistency, responsive/mobile behaviour and
  chart/table readability. Correct German technical terminology. Do not simplify at the cost
  of physical meaning; users must see how a result was obtained and its limits.
- The PDF is a full engineering deliverable. When calculations or analyses change, check
  whether the PDF needs the same change. App and PDF must agree on annual generation,
  consumption, battery size, cycles, energy balance, losses, seasonal data and explanations.

## 14. Git and repository safety

- Check `git status` before starting; preserve uncommitted work by the owner or other agents.
  Do not overwrite conflicting changes from another agent — report them.
- **Active repository (owner decision 2026-12-25):** `~/Developer/pvnavigator` is the only
  development repository. The copy in the Yandex Disk sync folder
  (`~/Yandex.Disk.localized/Cursor/pvnavigator`) is retired: never develop, run servers, test
  or commit there.
- **Commit and push workflow (owner-approved 2026-12-25):**
  - Commit each completed and verified task on the current branch.
  - Push approved commits promptly. The repository is **public** on GitHub, so a push publishes
    the commits.
  - A push to a non-production branch creates normal Vercel Preview deployments. They are
    permitted after the security checks below. Preview URLs are behind Vercel Authentication.
  - Production merges and deployments need explicit owner approval each time. That covers
    merging or pushing to `main` (Hub, SPEICHERGRENZE) or `feat/speicherwert` (SPEICHERWERT's
    Production Branch, `docs/deploy.md`), promoting a Preview, and redeploying Production.
  - Security checks before every push:
    1. The outgoing diff (`git diff origin/<branch>..HEAD`) holds no credentials, tokens,
       private customer data (names, addresses, e-mails, real calculation payloads) or local
       research datasets.
    2. No `.env*`, `research/`, `tmp/`, `.claude/` or `.vercel/` files are added.
    3. The change gives Preview deployments no new path to production write credentials or live
       Stripe operations.
  - Never commit credentials, private customer data or local research datasets.
- Without explicit permission, never: force-push, create/switch branches, rewrite pushed
  history, delete files, reset others' changes, `git reset --hard`, `git clean`, deploy to
  production, `supabase db push`, modify the production database, secrets or production env
  vars, or change Stripe products/prices.
- Do not print API keys, tokens, passwords or `.env*` contents.
- Do not add dependencies without need and a stated reason.
- Vercel: each app is its own project with Root Directory = the app folder (`docs/deploy.md`);
  the root `public/` and root Next skeleton are leftovers and must not serve any app.

## 15. Communication and reporting

- English for development communication, audits, plans, code comments, test descriptions and
  reports. German for customer-facing UI, public Methodik and PDF reports. Follow existing
  naming conventions in code.
- Be concise, technical and evidence-based. Summarise long command output; do not repeat
  established findings.
- Keep reads, tool calls and verification proportional to the task: read only relevant files,
  no repository-wide audits unless requested or needed for a critical calculation change.
  Do not investigate or fix unrelated issues; report significant incidental findings separately.
- After a substantial task report: what was investigated · findings · changes · files changed ·
  tests added · checks actually run · results · remaining risks · decisions needing approval ·
  git status. State explicitly what was not done or not verified.

## 16. Core principle

Correctness over speed. Physical validity over visual appeal. Scientific transparency over
marketing. Independent verification over author confidence. The goal is a tool that private
customers, engineers and professional PV companies can trust.
