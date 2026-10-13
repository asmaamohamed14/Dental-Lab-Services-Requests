# Power Automate / Dataverse Flows

## Important caveat

**No flow definitions exist in this repository.** This repo was scanned for `.json` flow exports, `.pa.yaml` files, and any solution package — none were found. Everything below was reconstructed from **comments in the Code App's source code** that describe flow behavior the app depends on or works around. Treat every row's "Confirmed from code / Needs confirmation" column literally: anything in the second category must be verified directly in the Power Automate portal / the Dataverse solution.

> TODO: get this team access to the Power Automate flows (and the solution they belong to) so this page can be completed with real flow names, trigger conditions, connection references, and error-handling configuration — ideally by exporting them into this repository (e.g. a `flows/` folder) so they're versioned alongside the Code App.

## Flow 1 — Remake approval creation

| | |
|---|---|
| **Confirmed from code** | A Dataverse flow is triggered when `dl_caserequests.dl_remakeflag` is set to `Yes`, and it creates a row in `dl_remakeapprovalses` linked to that case. |
| **Known bug (confirmed from code)** | This flow has been observed to fire **twice** for a single update (confirmed via its run history: two runs with the identical start time), creating two duplicate pending approval rows per remake. `src/pages/RemakeApprovals.tsx` works around this **client-side only** — it collapses duplicate pending rows for the same case so only the earliest is shown/actionable — but the root cause (double trigger) has not been fixed in the flow itself. |
| Exact flow name | Needs confirmation — referred to in code comments as `"DL-RemakeApproval"` |
| Trigger details (exact condition, any filters) | Needs confirmation |
| Inputs | Needs confirmation (presumably: the triggering Case Request record) |
| Outputs | A new `dl_remakeapprovalses` row |
| Other steps (e.g. sending the advisor notification email) | Needs confirmation — the Code App supports being deep-linked as `?page=remake&approvalId=<guid>` (see `src/App.tsx`, `src/pages/RemakeApprovals.tsx`), strongly suggesting an email or Teams notification flow exists that builds this link, but no such flow was found in this repo |
| Connections used | Needs confirmation |
| Error handling / retry policy | Needs confirmation — the duplicate-trigger bug above suggests this should be reviewed |
| Owner | Needs confirmation |

## Flow 2 — Replacement case creation

| | |
|---|---|
| **Confirmed from code** | A Dataverse flow triggers on `dl_remakeapprovalses.dl_advisordecision` changing, and creates a new `dl_caserequests` row (status = `Remake`) carrying over the original case's clinical details. The Code App explicitly does **not** create this replacement case itself — a code comment in `src/pages/RemakeApprovals.tsx` states this was a deliberate decision: if the app also created the case, every approval would produce two independent replacement cases. |
| Exact flow name | Needs confirmation — referred to in code comments as `"DL-RemakeCreate"` |
| Trigger details | Fires on change of `dl_advisordecision` — presumably filtered to `Approve` only, but this is not confirmed |
| Inputs | The decided Remake Approval record (and, via it, the original Case Request) |
| Outputs | A new `dl_caserequests` row, linked back to the original via `dl_remakecaserefrence` |
| Connections used | Needs confirmation |
| Error handling | Needs confirmation |
| Owner | Needs confirmation |

## Flow 3 — Advisor notification (presumed)

| | |
|---|---|
| **Confirmed from code** | The Code App can be opened via a URL containing `?page=remake&approvalId=<guid>` and will deep-link straight to that specific remake approval (`src/App.tsx` reads `page`/`approvalId` from the launch URL or the Power Apps SDK's query params; `src/pages/RemakeApprovals.tsx` opens that record once it appears in the loaded list). A code comment explicitly calls this "the advisor-notification email." |
| Existence | **Not confirmed** — inferred only from the deep-link support existing; the flow itself was not found in this repo |
| Trigger | Needs confirmation (likely: new pending `dl_remakeapprovalses` row) |
| Channel | Needs confirmation (email vs. Teams vs. other) |
| Link format produced | Must match `<code-app-url>?page=remake&approvalId=<dl_remakeapprovalsid>` for the deep link to work |
| Owner | Needs confirmation |

## Other automation referenced but not confirmed as flows

- `dl_casesteps.dl_tatflag`, `dl_benchmarktat`, and `dl_stepdurationdays` (used by the Performance → Bottleneck Registry report) are only ever **read** by this Code App, never written. Something else (a calculated/rollup column, a flow, or a plug-in) must be populating them.

  > TODO: confirm what calculates these three fields.

## Checklist for completing this document

- [ ] Export or otherwise obtain the real definitions of Flow 1, 2, and 3 (if it exists)
- [ ] Confirm exact flow names, trigger filters, and connection references
- [ ] Confirm/fix the Flow 1 double-trigger bug at the source
- [ ] Document error handling and retry/timeout settings for each flow
- [ ] Confirm what populates `dl_tatflag` / `dl_benchmarktat` / `dl_stepdurationdays`
- [ ] Confirm flow ownership (who maintains them)
