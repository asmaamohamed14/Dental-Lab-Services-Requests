# Data and Connectors

## Connector

Exactly **one** Power Platform connector is registered for this Code App (`power.config.json` → `connectionReferences`):

| Connection reference ID | Connector | Data source(s) | Auth |
|---|---|---|---|
| `d278e009-8165-4dd5-b584-245f5d814204` | Microsoft Dataverse (`shared_commondataserviceforapps`) | `commondataserviceforapps` | OAuth (signed-in user) |

This single connector is used two ways in the code:

1. **Generated per-table services** (`src/generated/services/*`) — auto-created by the Power Apps Code Apps tooling from the schemas in `.power/schemas/dataverse/*.Schema.json`. These always target the Code App's **home** environment.
2. **Generic cross-environment calls** (`MicrosoftDataverseService.*WithOrganization`, wrapped by `src/lib/crossOrgDataverse.ts`) — used for everything the app actually reads/writes, targeting the separate **data** environment. See [02-architecture.md](02-architecture.md).

No other connector (SharePoint, Outlook, HTTP, custom connector, etc.) is referenced anywhere in this repo.

## Tables actually used by the app

All of these live in the **data environment** (`TARGET_ORG`, currently "Live Environment"), reached via the cross-org wrapper (`src/lib/crossOrgServices.ts`). "Used by" lists which page(s) read or write it.

| Table (display name) | Logical / entity set name | Used by | Purpose |
|---|---|---|---|
| Case Request | `dl_caserequests` | Dashboard, Production Hub, Remake Approvals, Performance | The core case/order record: patient, doctor, service, teeth, shade, dates, status, remake flag |
| Case Step | `dl_casesteps` | Dashboard (read), Production Hub (read/write), Performance | One production step instance per case: assigned technician, status, start/finish time, delay flag/reason/justification |
| DL Services Steps (reference) | `dl_dlservicesstepses` | Production Hub, Dashboard | Defines the ordered steps that belong to a given service (step name, sequence number) |
| DL Services (reference) | `dl_dlserviceses` | Dashboard, Production Hub, Remake Approvals, Performance | Service catalog (e.g. crown, bridge, denture type) |
| Sub-Speciality (reference) | `dl_subspecialities` | Dashboard, Remake Approvals, Performance | Clinical sub-speciality lookup |
| Technician (reference) | `dl_technicians` | Production Hub, Performance | A lab technician record; **linked to a Users (`systemusers`) record** via the `dl_technicianname` lookup so technicians can be identified/searched by their real user account |
| Delay Reason (reference) | `dl_delayreasons` | Production Hub, Performance | Reasons a step can be delayed |
| Remake Reason (reference) | `dl_remakereasons` | Dashboard, Remake Approvals, Performance | Reasons a case is sent for remake / rejected |
| Remake Approvals | `dl_remakeapprovalses` | Dashboard (read), Remake Approvals | One row per remake request awaiting (or holding) an advisor's decision |
| Pouring | `dl_pourings` | Pouring Station | One pouring task per case |
| KSA Patients | `opd_ksapatientses` | Dashboard, Production Hub, Pouring Station, Performance | **The patient table this app actually reads** (name, phone, code, business unit) |
| Users | `systemusers` | everywhere (Doctor identity, Technician identity, current-user resolution, role resolution) | Standard Dataverse users table |
| Role / Security Role relationship | `role` (+ the `systemuserroles` association) | all pages indirectly, via `lib/roles.ts` | Used only to resolve the signed-in user's Dataverse security roles for in-app access control — see [06-security-and-permissions.md](06-security-and-permissions.md) |

## Tables that exist in the generated SDK but are **not used**

The Power Apps tooling generated models/services for these tables (they're reachable from the same Dataverse connection), but no page in this app ever calls them. Flagging this so nobody assumes they're live data paths, and so a security review doesn't grant write access nobody needs:

| Table | Logical name | Note |
|---|---|---|
| Patient | `dl_patients` | A second, apparently-legacy patient table. The app uses **KSA Patients** (`opd_ksapatientses`) instead. |
| Delay Follow Up | `dl_delayfollowups` | Generated, never imported into any page. |
| KSA Services | `opd_ksaserviceses` | Generated, never imported. The app uses **DL Services** (`dl_dlserviceses`) instead. |
| KSA Visits | `opd_ksavisitses` | `dl_caserequests` even has a `dl_opd_KSAVisits` lookup column to it, but the app never reads or displays that lookup anywhere. |

> TODO: confirm with the Dataverse/solution owner whether `dl_patients`, `dl_delayfollowups`, `opd_ksaserviceses`, and `opd_ksavisitses` are used by **other** apps (e.g. the Canvas App, a hospital/OPD system) sharing this environment — if not, they may be candidates for cleanup, but that decision is outside this Code App's scope.

## Key data model: Case Request and Case Step

### `dl_caserequests` (Case Request) — selected fields

| Field | Type | Notes |
|---|---|---|
| `dl_name` | text | Case display name/number |
| `dl_status` | choice | `New`(121840000), `Remake`(121840004), `Rejected`(121840005), `Fail Remake`(121840006), `Done`(121840007) |
| `dl_doctor` (`_dl_doctor_value`) | lookup → Users | Requesting doctor |
| `dl_patientksa` (`_dl_patientksa_value`) | lookup → KSA Patients | |
| `dl_services` (`_dl_services_value`) | lookup → DL Services | |
| `dl_subspeciality` (`_dl_subspeciality_value`) | lookup → Sub-Speciality | |
| `dl_tooth21` | multi-select choice | FDI tooth numbers (11–48), see `src/lib/dv.ts` `FDI_ORDER` |
| `dl_shade` / `dl_newshade` | choice | Shade guide (A1–D4) |
| `dl_requestdatetime` / `dl_deliverydate` | datetime | |
| `dl_remakeflag` | choice | `Yes`(121840000) / `No`(121840001) — set to `Yes` to trigger the remake-approval Dataverse flow |
| `dl_remakereason` (`_dl_remakereason_value`), `dl_remakereasontext`, `dl_remakenotes` | lookup / text | Captured when flagging for remake or rejecting |
| `dl_remakecaserefrence` (`_dl_remakecaserefrence_value`) | lookup → Case Request | Links a replacement case back to the original (set by the Dataverse flow, not this app) |
| `dl_rejectionreason` | text | Captured on Reject |

### `dl_casesteps` (Case Step) — selected fields

| Field | Type | Notes |
|---|---|---|
| `dl_case` (`_dl_case_value`) | lookup → Case Request | |
| `dl_step` (`_dl_step_value`) | lookup → DL Services Steps | Which step definition this instance is |
| `dl_assignedtechnician` (`_dl_assignedtechnician_value`) | lookup → Technician | |
| `dl_stepstatus` | choice | `Not Started`(121840000), `In Progress`(121840001), `Delayed`(121840002), `Done`(121840003) |
| `dl_startedat` / `dl_finishedat` | datetime | |
| `dl_delayflag` | boolean | |
| `dl_delayreason` (`_dl_delayreason_value`) / `dl_delayreasontext` / `dl_delayjustification` | lookup / text | |
| `dl_tatflag` | boolean | Set (presumably by a Dataverse calculation/flow) when the step has exceeded its benchmark turn-around time — drives the Performance "Bottleneck Registry" |
| `dl_benchmarktat` / `dl_stepdurationdays` | number | Read-only computed-looking fields surfaced in the generated model; **not currently displayed by any page** |

> TODO: confirm where `dl_tatflag`, `dl_benchmarktat`, and `dl_stepdurationdays` are calculated (a Dataverse calculated/rollup column, a Power Automate flow, or a plug-in) — this repo only reads them, it never sets them.

### `dl_technicians` (Technician)

| Field | Type | Notes |
|---|---|---|
| `dl_name` | text | Fallback display name |
| `dl_technicianname` (`_dl_technicianname_value`) | lookup → Users | **Preferred** display name source — added so technicians can be searched/picked by their real user account; see [09-known-issues-and-future-work.md](09-known-issues-and-future-work.md) for a gotcha around selecting this field |

A Technician record is auto-created by the app the first time someone picks a Users-table person in Production Hub's "Assigned Technician" search who doesn't already have one (`pickTechnicianUser` in `src/pages/ProductionHub.tsx`).

## Option sets (choices) used in code

Mirrored as constants in `src/lib/dv.ts` so the UI doesn't hardcode magic numbers in multiple places:

| Constant | Table.Field | Values |
|---|---|---|
| `CASE_STATUS` | `dl_caserequests.dl_status` | New, Remake, Rejected, FailRemake, Done |
| `STEP_STATUS` | `dl_casesteps.dl_stepstatus` | NotStarted, InProgress, Delayed, Done |
| `POURING_STATUS` | `dl_pourings.dl_pouringstatus` | Done, NotDone |
| `ADVISOR_DECISION` | `dl_remakeapprovalses.dl_advisordecision` | Approve, Reject |
| `REMAKE_FLAG` | `dl_caserequests.dl_remakeflag` | Yes, No |
| `SHADES` | `dl_caserequests.dl_shade` / `dl_newshade` | A1…D4 |
| `FDI_ORDER` | `dl_caserequests.dl_tooth21` | FDI tooth numbering 11–48 |

## Client-side reference data and caching

Because the generated services don't support `$expand`, the app resolves every lookup's display name itself:

- `src/lib/refs.ts` fetches each reference table **once per key** (patients, users, services, specialities, service steps, technicians, delay reasons, remake reasons — `cases` is the one exception, always fetched fresh) and joins by id on the client.
- Reference data is cached in memory for **5 minutes** per key (`REF_TTL_MS`) to avoid re-downloading on every page/tab switch; `clearRefsCache()` forces an immediate refetch (used right after creating a new Technician record, for example).
- This cache is **in-memory only** — a full browser refresh always starts clean.

> TODO: confirm with the business whether a 5-minute staleness window for reference data (service names, technician names, etc. — not case data, which is always fetched fresh) is acceptable, or whether it should be shorter/configurable.
