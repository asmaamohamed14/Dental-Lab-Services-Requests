# Developer Notes (Internal)

Not part of the shared documentation set. Risky areas, known bugs, and technical debt for whoever maintains this codebase next.

## Risky / fragile areas

- **`TARGET_ORG` constant (`src/lib/crossOrgDataverse.ts`)** — a single hardcoded string decides which Dataverse environment holds *all* business data. There is no runtime validation that the schema in that environment matches what the generated models expect; a mismatch fails silently (see below) rather than with a clear error.
- **Dataverse `$select` on lookup columns** — a real bug was hit and fixed during development: selecting a lookup's bare navigation-property name (e.g. `dl_technicianname`) instead of its underscore-prefixed value annotation (`_dl_technicianname_value`) makes the *entire* `getAll()` request fail. Because every reference-data fetch in `src/lib/refs.ts` is wrapped in `safeRows()` (swallows failures to `[]`), this surfaced as "every technician in the app disappeared," not as a visible error. Any new `$select` addition involving a lookup column should use the underscore-prefixed name.
- **PATCH omission vs. explicit `null`** — Dataverse leaves a field untouched if it's omitted from a PATCH body; only an explicit `null` (via `"field@odata.bind": null` for a lookup) clears it. A bug of this exact shape was found and fixed in `ProductionHub.tsx`'s step-save logic (clearing a technician didn't persist). Watch for the same class of bug anywhere a field can be cleared.
- **Fail-open role resolution (`src/lib/roles.ts`)** — any Dataverse privilege or network failure while resolving the signed-in user's role results in **unrestricted** access, not restricted access, logged only as a `console.warn`. This is deliberate (see `docs/en/10-roles-and-permissions-technical.md`) but is an easy thing to "fix" into fail-closed without realizing it was intentional — don't, without a product decision first.
- **In-memory 5-minute reference cache (`src/lib/refs.ts`)** — any code path that creates a new reference record (new Technician, etc.) must call `clearRefsCache()` before re-reading, or the new record won't resolve for up to 5 minutes. Easy to forget when adding a new "create on the fly" feature.
- **Manually-added generated model fields** — `dl_technicianname` / `_dl_technicianname_value` were hand-added to `src/generated/models/Dl_techniciansModel.ts` ahead of the Dataverse schema/generator catching up. If the Code Apps CLI is ever re-run to regenerate models, confirm this field survives (or re-add it) rather than assuming regeneration is safe to run blindly.

## Confirmed bug, not yet fixed at the source

The Dataverse flow that creates a Remake Approval row (Flow C in `docs/en/08-power-automate-flows.md`) has been observed firing twice per remake (confirmed via its run history — two runs with identical start times). `src/pages/RemakeApprovals.tsx` dedupes pending rows per case client-side as a workaround; the flow itself has not been corrected.

## Technical debt / dead code

- `src/generated/models|services` for `Dl_patients`, `Dl_delayfollowups`, `Opd_ksaserviceses`, `Opd_ksavisitses` are generated but never imported by any page. `Dl_delayfollowups` specifically is **written** by Flow B but never read back by this app.
- No automated test suite exists (no `*.test.ts(x)` files, no test runner configured).
- `package.json` still has the Vite template default `"version": "0.0.0"` and `"name": "vite"` — never renamed/versioned for this project.
- `exportExcel()` in `Performance.tsx` produces an HTML table saved with an `.xls` extension (via a Blob), not a genuine `.xlsx`/OOXML file. Works fine in Excel; would fail strict file-format validation.
- Vite build consistently warns about chunk sizes over 500 KB (`ToothChart3D` ~925 KB due to Three.js, `all.min.js` ~1.47 MB — the full Font Awesome icon set). Not currently causing user-facing problems, but worth addressing if load time becomes a concern.

## Environment/tooling notes specific to this project

- `pac auth select` must be re-run immediately before every `pac code push` — other `pac` commands run earlier in a session (e.g. `pac auth list`, `pac solution list` against a different environment) change the active profile.
- The account used to develop this app (`asmaa.abdelfadeel@andalusiagroup.net`) has maker privileges in "Code App Development" but **lacks `prvReadPublisher`** in "Live Environment" — `pac solution list`/`export` fail there. Whoever investigates the Dataverse flows next will need either elevated privilege in Live Environment or to work with someone who already has it.
- A read-only `pac solution export --name DentalLabServicesRequests` against "Code App Development" confirmed that solution's only component is this Code App itself (registered as a Canvas App–type component whose asset is the built React bundle, under `CanvasApps/<schemaName>_CodeAppPackages/`) — there is **no separate Canvas App** for this project, and no flows in that solution.
