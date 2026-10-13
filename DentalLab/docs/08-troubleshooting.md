# Troubleshooting

## Where to look first

- **Browser DevTools console** — nearly every data-loading failure in this app is caught and logged, often with a `[roles]` or similar prefix, rather than crashing the page. Reference-data load failures are swallowed into an empty list (`safeRows()` in `src/lib/dv.ts`) specifically so one broken lookup table doesn't break the whole page — which means **an empty-looking section is a silent-failure symptom, not necessarily "there's no data."**
- **Network tab** — every data call goes through the Dataverse connector (`MicrosoftDataverseService...WithOrganization`); a failed one will show the Dataverse error payload.
- There are no server-side application logs for this app beyond standard Power Platform/Dataverse connector telemetry (not covered in this repo).

## Common issues

### A whole section/table shows empty, but you know there's data

**Likely cause:** the `getAll()` call for that table failed and was silently swallowed to `[]`.

Known concrete cause already hit in this project: **a Dataverse Web API `$select` must reference a lookup's foreign-key annotation with an underscore prefix (`_dl_technicianname_value`), not the bare navigation-property name (`dl_technicianname`).** Selecting the bare name makes the *entire* request fail (not just that field), and because the fetch is wrapped in `safeRows()`, the symptom was "every technician in the app disappeared" with no visible error — confirmed by temporarily adding a debug line that printed `refs.technicians.size === 0`.

**How to check:** add a temporary debug line (or breakpoint) printing the size of the relevant map in `src/lib/refs.ts`'s `loadRefs()` result, or inspect the Network tab for a failed `ListRecordsWithOrganization` call and read its error body.

**Other possible causes for the same symptom:**
- The signed-in user's Dataverse security role lacks Read privilege on that table (see [06-security-and-permissions.md](06-security-and-permissions.md)).
- `TARGET_ORG` points at an environment where that table/column doesn't exist or doesn't match the expected schema (see [07-deployment-alm.md](07-deployment-alm.md)).
- A newly created record (e.g. a new Technician) isn't showing up yet — see the caching note below.

### A value I just picked/changed disappears after navigating away and back (without saving)

Check whether it's a genuine bug or the 5-minute reference-data cache serving stale data. `src/lib/refs.ts` caches each reference table (patients, users, services, technicians, etc. — **not** cases, which are always fresh) for 5 minutes in memory. If you create a new reference record (e.g. a new Technician) and the code path that creates it doesn't call `clearRefsCache()` before reloading, the new record won't resolve until the cache naturally expires or the page is fully reloaded.

**Fix pattern already used in this codebase** (`ProductionHub.tsx`'s `pickTechnicianUser`): call `clearRefsCache()` immediately after creating the new record and before re-fetching.

### A field I cleared and saved still shows its old value

Check whether the save logic **omits** the field when it's empty instead of explicitly sending `null`. Dataverse PATCH semantics: an **omitted** field leaves the existing value untouched; only an explicit `null` (via `"field@odata.bind": null` for a lookup) clears it. `ProductionHub.tsx`'s `saveStep()` has a comment specifically flagging this for the Assigned Technician field — if a similar bug shows up elsewhere, it's almost certainly the same root cause.

### I pushed a new build but the app still behaves like the old one

The signed-in user's browser session needs a **full reload** (not just re-navigating) to pick up the new JS bundle — `pac code push` does not push a refresh to already-open sessions. Always ask "did you do a full refresh?" before assuming a fix didn't deploy.

### `pac code push` deployed to the wrong environment / app

Run `pac auth list` and confirm the active profile (`*`) is the one you expect — other `pac` commands run earlier in the session can silently switch it. Always `pac auth select --index 1` ("Code App Development") immediately before pushing. See [07-deployment-alm.md](07-deployment-alm.md).

### A user can see/do more or less than their role should allow

1. Check what Dataverse security role(s) they actually hold, and whether the role name matches the expected `Dental Lab Request-<Role>` pattern (see [06-security-and-permissions.md](06-security-and-permissions.md) for the keyword list).
2. Check the browser console for a `[roles]`-prefixed warning — if role resolution failed (e.g. the user's session lacks Read privilege on the `Role` table), the app **fails open** and grants full access rather than restricting anything. This is a deliberate design choice, not a bug, but it means a Dataverse privilege problem shows up as "this user can see everything" rather than an obvious error.

### Icons render as empty boxes

This should not happen if `src/lib/fa-init.ts` is intact and runs before any component renders (it's imported first thing in `src/main.tsx`). If it does happen, re-check that `window.FontAwesomeConfig` is being set *before* the dynamic `import()` of the Font Awesome bundle — this only reproduces inside the actual Power Apps host, not on `localhost`. See [04-code-app.md](04-code-app.md).

### Build warns about large chunks

Expected today (ToothChart3D/Three.js and the full Font Awesome icon set are both large) — not a failure. See [09-known-issues-and-future-work.md](09-known-issues-and-future-work.md).
