# 7. Data Sources

[Back to index](index.md)

## Connector

Exactly one Power Platform connector is registered for this app (`power.config.json` → `connectionReferences`):

| Connector | Data source | Authentication |
|---|---|---|
| Microsoft Dataverse (`shared_commondataserviceforapps`) | `commondataserviceforapps` | OAuth (signed-in user, via Microsoft Entra ID) |

It is used two ways in the code: the **generated** per-table services (`src/generated/services/`, limited to the app's home environment) and the **cross-environment** services (`src/lib/crossOrgServices.ts`, used by every page) that reach the separate data environment. See [Architecture](04-architecture.md).

## Tables used, and where

| Table (display name) | Logical name | Used in | Key columns used |
|---|---|---|---|
| Case Request | `dl_caserequests` | Dashboard, Production Hub, Remake Approvals, Performance | `dl_name`, `dl_status`, `dl_doctor`, `dl_patientksa`, `dl_services`, `dl_subspeciality`, `dl_tooth21`, `dl_shade`/`dl_newshade`, `dl_requestdatetime`, `dl_deliverydate`, `dl_remakeflag`, `dl_remakereason`, `dl_remakenotes`, `dl_remakecaserefrence`, `dl_rejectionreason` |
| Case Step | `dl_casesteps` | Dashboard (read), Production Hub, Performance | `dl_case`, `dl_step`, `dl_assignedtechnician`, `dl_stepstatus`, `dl_startedat`, `dl_finishedat`, `dl_delayflag`, `dl_delayreason`, `dl_delayjustification`, `dl_tatflag` |
| DL Services Steps (reference) | `dl_dlservicesstepses` | Production Hub, Dashboard | Step name, sequence number, parent service |
| DL Services (reference) | `dl_dlserviceses` | Dashboard, Production Hub, Remake Approvals, Performance | Service name |
| Sub-Speciality (reference) | `dl_subspecialities` | Dashboard, Remake Approvals, Performance | Name |
| Technician (reference) | `dl_technicians` | Production Hub, Performance | `dl_name`, `dl_technicianname` (lookup to Users) |
| Delay Reason (reference) | `dl_delayreasons` | Production Hub, Performance | Reason text |
| Remake Reason (reference) | `dl_remakereasons` | Dashboard, Remake Approvals, Performance | Reason text, category |
| Remake Approvals | `dl_remakeapprovalses` | Dashboard (read), Remake Approvals | `dl_case`, `dl_advisordecision`, `dl_advisorjustification`, `dl_remakereason` |
| Pouring | `dl_pourings` | Pouring Station | `dl_case`, `dl_pouringstatus`, `dl_completiondate`, `dl_PouringTechician` |
| KSA Patients | `opd_ksapatientses` | Dashboard, Production Hub, Pouring Station, Performance | Name, phone, code, business unit |
| Users | `systemusers` | Every page (doctor identity, technician identity, current-user and role resolution) | Full name, email, domain name, Azure AD object ID |
| Role / Security Role relationship | `role` (+ `systemuserroles`) | Role resolution (`src/lib/roles.ts`) | Role name |
| Delay Follow Up | `dl_delayfollowups` | *Not read by this app* — written by a Dataverse flow when a step is delayed; see [Power Automate Flows](08-power-automate-flows.md) | — |

## Tables that exist but are not used by this app

The Dataverse connection also exposes these tables, generated into the codebase by the tooling, but no page in this app reads or writes them:

| Table | Logical name | Note |
|---|---|---|
| Patient | `dl_patients` | The app uses **KSA Patients** (`opd_ksapatientses`) instead |
| KSA Services | `opd_ksaserviceses` | The app uses **DL Services** (`dl_dlserviceses`) instead |
| KSA Visits | `opd_ksavisitses` | Case Request has a lookup column to this table, but no page reads it |

## Choice (option set) values used in code

| Field | Values |
|---|---|
| `dl_caserequests.dl_status` | New, Remake, Rejected, Fail Remake, Done |
| `dl_casesteps.dl_stepstatus` | Not Started, In Progress, Delayed, Done |
| `dl_pourings.dl_pouringstatus` | Done, Not Done |
| `dl_remakeapprovalses.dl_advisordecision` | Approve, Reject |
| `dl_caserequests.dl_remakeflag` | Yes, No |
| `dl_caserequests.dl_shade` / `dl_newshade` | Shade guide A1–D4 |
| `dl_caserequests.dl_tooth21` | FDI tooth numbers 11–48 (multi-select) |

## Caching

Reference tables (services, technicians, users, etc. — not case data, which is always fetched fresh) are cached in the browser's memory for 5 minutes to avoid re-fetching on every page switch. This cache is cleared automatically on a full page reload, and explicitly right after creating a new reference record (e.g. a new Technician) so it appears immediately.

[Previous: Project Structure](06-project-structure.md) · [Next: Power Automate Flows](08-power-automate-flows.md)
