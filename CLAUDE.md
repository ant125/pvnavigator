# CLAUDE.md — PVNAVIGATOR_

Persistent instructions for Claude Code in this repository. Current code and verified
documentation define the project state. Never present planned features as implemented.

## 1. Identity

- **PVNAVIGATOR_** — engineering platform for analysing, modelling and planning PV systems
  and home energy systems.
- **SpeicherGrenze** (`apps/speicher-physik`, speicher.pvnavigator.de) — scientifically grounded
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
  not linked). B11 calculation flow: `/` is the start page (existing calculation or new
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
  check (`checkSpeicherwertReadiness`). Migrations local only; used by the local B11 flow of `apps/speicherwert` (CPU part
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
  `AccountHeader.tsx`/`AccountFooter.tsx`/`account.css` and `HomeHeader.tsx`/`home.css` (Hub) and `layout.tsx`/`SessionBar.tsx`
  (Speicherwert). Links to the Methodik from other apps use `getMethodikUrl()` (`@pv-auth/session`).
- Stored reports are historical snapshots (`result_schema_version`); reopening never reruns physics.
- New engineering constants/assumptions require a registry entry in `@pv-methodology/registry`
  before becoming production logic. Never hardcode official source URLs in apps, docs or PDFs.
- No large refactors inside a local bug fix.

## 5. Commands (verified 2026-12-12)

```bash
npm install
npm run dev:speicher-physik          # port 3001; dev:hub → port 3000; dev:speicherwert → port 3002
npm test --workspace=apps/speicher-physik      # ~2 min, 122 files
npm test --workspace=apps/pvnavigator-web
npm test --workspace=packages/pv-core          # same for pvgis-adapter, bdew-profile,
                                               # ev-profile, heatpump-profile, geocoding,
                                               # pv-access, auth-session
npm run build:speicher-physik        # Next.js production build
npm run lint --workspace=apps/speicher-physik
npx tsc --noEmit -p apps/speicher-physik
```

- There is no root `test` script; `packages/pv-methodology` has no tests.
- Dated baseline (Batch I, 2026-12-12, on top of 26b68ee), not a permanent assumption — re-check
  when it matters. Actual exit codes: `npm test` speicher-physik **0** (836 passed, 1 skipped,
  122 files, ~140 s, no unhandled errors); `npm test` pvnavigator-web **0** (289 passed, 43 files);
  `tsc --noEmit` **0** errors for both apps; ESLint 0 errors (warnings: speicher-physik 32,
  pvnavigator-web 1); `next build` exit **0** for both apps. Builds ran in an isolated copy of the
  working tree (dev servers were running) with `.env*` excluded and inert
  `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` placeholders; no production Supabase
  contact. Caveat: a stale `apps/*/.next/types/validator.ts` from an earlier build can make `tsc`
  fail on a removed route until the next `next build` regenerates it (generated, untracked).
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
  emits (data files are byte-identical; origin unverified); real-browser behaviour of the
  2026-12 UI fixes is **not verified** (jsdom only; no browser-test tooling in the repo, none run).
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
- Without explicit permission, never: commit, push, force-push, create/switch branches,
  delete files, reset others' changes, `git reset --hard`, `git clean`, deploy to production,
  `supabase db push`, modify the production database, secrets or production env vars,
  or change Stripe products/prices.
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
