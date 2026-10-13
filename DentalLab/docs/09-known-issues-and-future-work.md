# Known Issues and Future Work

## Known issues

| # | Issue | Impact | Where |
|---|---|---|---|
| 1 | The Dataverse flow that creates a Remake Approval row fires **twice** per remake, confirmed via its run history. | Two duplicate pending approval rows per remake request; worked around client-side (dedup in `RemakeApprovals.tsx`) but not fixed at the source. | Dataverse flow (not in this repo) — see [05-power-automate-flows.md](05-power-automate-flows.md) |
| 2 | The app's **data** environment (`TARGET_ORG`) is a hardcoded, commented-inline constant, not a configuration setting. | Switching environments requires a code change + rebuild + redeploy; easy to leave pointed at the wrong environment, or to forget updating it when promoting to a new environment. | `src/lib/crossOrgDataverse.ts` |
| 3 | Role resolution and table-read failures **fail open** (grant full/unrestricted access) rather than failing closed, with only a console warning as a trace. | A Dataverse permissions problem on the `Role` table silently gives a user the entire unrestricted app instead of a visible error. | `src/lib/roles.ts` |
| 4 | Several generated tables/fields are unused dead weight: `dl_patients`, `dl_delayfollowups`, `opd_ksaserviceses`, `opd_ksavisitses`, and the `dl_opd_KSAVisits` lookup on Case Request. | No functional impact, but risks confusing future maintainers about which patient/services table is "the real one," and may lead to granting unnecessary Dataverse privileges. | See [03-data-and-connectors.md](03-data-and-connectors.md) |
| 5 | Build output has large JS/CSS chunks (Three.js ~925 KB, full Font Awesome icon set ~1.47 MB, one combined CSS file ~815 KB), with no code-splitting beyond the automatic Three.js chunk. | Slower initial load than necessary, especially on constrained networks. | Noted at every `npm run build` | 
| 6 | No automated test suite (unit, integration, or end-to-end) exists in this repo. | Regressions (like the technician-resolution and "clear doesn't save" bugs fixed during this project) are only caught by manual testing. | Whole repo |
| 7 | "Export Excel" buttons (Performance page) generate an HTML table saved with an `.xls` extension via a Blob, not a real `.xlsx` workbook. | Opens correctly in Excel, but isn't a genuine OOXML file — could confuse tooling that validates file format rather than extension. | `src/pages/Performance.tsx` → `exportExcel()` |
| 8 | `dl_casesteps.dl_tatflag`, `dl_benchmarktat`, `dl_stepdurationdays` are read but their source of truth (calculated column? flow? plug-in?) is undocumented here. | Can't fully explain Bottleneck Registry numbers without knowing how "benchmark TAT" is computed. | See [05-power-automate-flows.md](05-power-automate-flows.md) |
| 9 | `package.json` version is still the Vite template default (`0.0.0`); no release versioning scheme. | Hard to tell which build is deployed where from the code alone. | `package.json` |
| 10 | The "own cases only" (Dentist) and "view only" (PX Team) restrictions are enforced by filtering an already-fetched full dataset on the client, not by a Dataverse-level record/privilege boundary. | If the user's Dataverse security role grants broader table read access than the UI implies, the restriction is UI-only, not a real security boundary. | `src/pages/Dashboard.tsx`, see [06-security-and-permissions.md](06-security-and-permissions.md) |

## Suggested future work

- Move `TARGET_ORG` (and ideally the connection/environment selection generally) to a setting that doesn't require a code change to update — e.g. an app setting read at runtime, if the Code App SDK supports one, or at minimum a clearly documented single source of truth outside the source file.
- Fix the duplicate-trigger bug in the remake-approval flow at its source, then remove the client-side dedup workaround.
- Add visible (not just console-logged) feedback when role resolution fails open, so an admin notices a Dataverse privilege gap instead of a user silently getting full access.
- Decide the fate of the unused generated tables (`dl_patients`, `dl_delayfollowups`, `opd_ksaserviceses`, `opd_ksavisitses`) — remove the unused generated code, or document why they're kept for a future feature.
- Add at least smoke-level automated tests around the save/clear logic for Case Step (the PATCH-omission-vs-null bug class is easy to reintroduce).
- Reduce bundle size: lazy-load `ToothChart3D` only when its tab/view is opened (if not already deferred far enough), and consider a subset Font Awesome build instead of `all.min.js`.
- Establish a real versioning/release process (git tags and/or `package.json` version bumps per `pac code push`).
- Get the Canvas App and Power Automate flows into version control alongside this Code App, so the whole solution's history lives in one place.

## Missing Info — full checklist

Everything below could not be confirmed from this repository alone and needs input from the team/Power Platform admin to finish the handover documentation properly:

- [ ] Does a **Canvas Power App** for this same business process exist, and if so, what is its relationship to this Code App (replaced? still used for something? by whom)? Screenshots/access needed.
- [ ] Access to the actual **Power Automate flow definitions** referred to in code comments as `"DL-RemakeApproval"` and `"DL-RemakeCreate"`, plus confirmation of the presumed advisor-notification email flow — exact names, triggers, connections, and error handling.
- [ ] Fix (or confirm already fixed) the remake-approval flow's double-trigger bug.
- [ ] What calculates `dl_casesteps.dl_tatflag`, `dl_benchmarktat`, and `dl_stepdurationdays`?
- [ ] Confirm the intended long-term Dev/Test/Prod mapping of the three observed Dataverse environments (Code App Development, DT New, Live Environment), and whether a formal solution-based ALM pipeline is wanted for this Code App.
- [ ] Is the leading-space `appDisplayName` (`" Dental Lab Services Requests"`) in `power.config.json` intentional?
- [ ] What is `pulse-shared-navigation` / "Pulse Apps" at the organizational level, and who owns that package/repo (`github:AmrMousaa/PulseSharedNavigation`)?
- [ ] Are `dl_patients`, `dl_delayfollowups`, `opd_ksaserviceses`, `opd_ksavisitses` used by any *other* app sharing the same Dataverse environment? (Needed before removing them.)
- [ ] The current, authoritative **Security Role Matrix** (which Dataverse table privileges each role should have) — a working copy exists as a spreadsheet outside this repo; link or attach it in [06-security-and-permissions.md](06-security-and-permissions.md).
- [ ] Confirm whether Dataverse-level record ownership/business-unit scoping backs the Dentist "own cases only" rule, or whether it's UI-only today.
- [ ] Repository/project owner names for each flow and for the Canvas App (for the "Owner" fields above).
- [ ] Decide on and document a versioning scheme for releases.
