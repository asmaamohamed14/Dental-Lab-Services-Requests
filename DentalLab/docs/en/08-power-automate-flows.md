# 8. Power Automate Flows

[Back to index](index.md)

> **Note on sourcing:** These flows are **not stored in this code repository** — Dataverse-triggered flows live inside the Dataverse environment that hosts the triggering tables (the data environment, "Live Environment"), not inside the Code App's own environment. A read-only export of the Code App's home-environment solution (`DentalLabServicesRequests`) was attempted for this documentation and confirmed it contains only the Code App itself — no flows. Listing solutions directly in the Live Environment was attempted and denied for lack of the `prvReadPublisher` privilege on that environment. The flow logic below is therefore reconstructed from screenshots of the flow designer canvases reviewed with the business owner, plus corroborating comments in the application source code. Exact **flow names** could not be confirmed from either source and are labeled descriptively below — see [Open Questions](../internal/open-questions.md).

## Summary

| Flow | Trigger | Purpose |
|---|---|---|
| A — Case Onboarding | A Case Request row is **added** | Automatically creates the case's Pouring task and one Case Step per step defined for the chosen service |
| B — Delay Follow-Up & Notification | A Case Step's `dl_delayflag` column is **modified** | Logs a Delay Follow Up record and emails a notification |
| C — Remake Approval & Advisor Notification | A Case Request's `dl_remakeflag` is **modified to Yes** | Creates a Remake Approval record and emails the advisor that a decision is needed |
| D — Remake Case Creation | A Remake Approval's `dl_advisordecision` is **modified to Approve** | Creates the replacement Case Request |

## How the app and the flows interact

```mermaid
flowchart LR
    App["DentalLab Pro\n(Code App)"] -->|creates/updates records| DV[("Dataverse tables\n(Live Environment)")]
    DV -->|triggers on row added/modified| A[Flow A: Case Onboarding]
    DV -->|triggers on dl_delayflag change| B[Flow B: Delay Follow-Up]
    DV -->|triggers on dl_remakeflag = Yes| C[Flow C: Remake Approval]
    DV -->|triggers on dl_advisordecision = Approve| D[Flow D: Remake Case Creation]
    A -->|writes Pouring + Case Steps| DV
    B -->|writes Delay Follow Up + sends email| DV
    C -->|writes Remake Approval + sends email| DV
    D -->|writes new Case Request| DV
    DV -->|read back| App
```

---

## Flow A — Case Onboarding

| | |
|---|---|
| **Purpose** | The moment a new case is requested, automatically set up everything the lab needs to start working on it, without manual data entry. |
| **Trigger type** | Dataverse: "When a row is added, modified or deleted" — Change type **Added**, Table **Case Requests**, Scope **Organization** |
| **Inputs** | The newly created Case Request record (in particular, its chosen Service) |
| **Outputs** | One new Pouring row; one new Case Step row per step defined for the case's service |
| **Connectors / data sources** | Microsoft Dataverse only |
| **Where it's invoked from in the app** | Not invoked by the app directly — it fires automatically whenever `Dl_caserequestsService.create(...)` (`src/pages/Dashboard.tsx`) successfully creates a case |

### Logic

```mermaid
flowchart TD
    T[Trigger: Case Request added] --> P[Add a new row: Pouring\nlinked to the new case]
    T --> L[List rows: DL Services Steps\nwhere Service = the case's Service\nsorted by sequence number]
    L --> E[Apply to each step found]
    E --> S[Add a new row: Case Step\nlinked to the case and this step]
```

---

## Flow B — Delay Follow-Up & Notification

| | |
|---|---|
| **Purpose** | Make production delays visible as soon as they're flagged, instead of only being discovered later. |
| **Trigger type** | Dataverse: "When a row is added, modified or deleted" — Change type **Modified**, Table **Case Steps**, Scope **Organization**, watching the **`dl_delayflag`** column |
| **Inputs** | The modified Case Step record |
| **Outputs** | A new Delay Follow Up row; a notification email |
| **Connectors / data sources** | Microsoft Dataverse; Outlook/email connector ("Send an email (V2)") |
| **Where it's invoked from in the app** | Not invoked by the app directly — it fires whenever `src/pages/ProductionHub.tsx` saves a step with its Delayed status/flag changed |

### Logic

```mermaid
flowchart TD
    T[Trigger: Case Step's dl_delayflag changes] --> G1[Get the related Case Request]
    G1 --> G2[Get the related KSA Patient]
    G2 --> D[Add a new row: Delay Follow Up]
    D --> M[Send an email notification]
```

> **Observed configuration detail:** the notification email's recipient is currently a specific named mailbox rather than a dynamically resolved role (e.g. "the case's lab supervisor"). See [Open Questions](../internal/open-questions.md).

---

## Flow C — Remake Approval & Advisor Notification

| | |
|---|---|
| **Purpose** | The moment a case is flagged for remake, formally queue it for an advisor's decision and make sure the advisor is notified — so a remake can't be flagged and then forgotten. |
| **Trigger type** | Dataverse: "When a row is added, modified or deleted" — Change type **Modified**, Table **Case Requests**, Scope **Organization**, watching **`dl_remakeflag`**, filtered to `dl_remakeflag eq Yes` |
| **Inputs** | The Case Request that was just flagged for remake |
| **Outputs** | A new Remake Approval row (linked to the case, decision left pending); a "Remake Decision Required" email |
| **Connectors / data sources** | Microsoft Dataverse; Outlook/email connector |
| **Where it's invoked from in the app** | Not invoked by the app directly — it fires whenever `src/pages/Dashboard.tsx` sets `dl_remakeflag = Yes` (via the "Remake" action) |

### Logic

```mermaid
flowchart TD
    T["Trigger: Case Request's dl_remakeflag\nchanges to Yes"] --> R[Add a new row: Remake Approval\nlinked to the case]
    R --> M["Send email: 'Remake Decision Required'\nincluding the case number, to the advisor"]
```

> **Known issue (confirmed from its run history):** this flow has been observed to trigger **twice** for a single remake request, producing two duplicate pending Remake Approval rows. The application works around this on the Remake Approvals screen by only showing the earliest pending row per case, but the duplicate trigger itself has not been corrected at the flow level. See [Future Enhancements](12-roadmap.md).
>
> **Observed configuration detail:** as with Flow B, the notification is sent to a specific named mailbox rather than a dynamically resolved advisor. See [Open Questions](../internal/open-questions.md).

---

## Flow D — Remake Case Creation

| | |
|---|---|
| **Purpose** | The moment an advisor approves a remake, create the replacement case automatically, carrying over the original case's clinical details, so the lab doesn't have to re-enter them. |
| **Trigger type** | Dataverse: "When a row is added, modified or deleted" — Change type **Modified**, Table **Remake Approvals**, Scope **Organization**, watching **`dl_advisordecision`**, filtered to `dl_advisordecision eq Approve` |
| **Inputs** | The approved Remake Approval row, and the Case Request it's linked to |
| **Outputs** | A new Case Request row (the replacement case) |
| **Connectors / data sources** | Microsoft Dataverse only |
| **Where it's invoked from in the app** | Not invoked by the app directly — it fires whenever `src/pages/RemakeApprovals.tsx` records an Approve decision. The application deliberately does **not** create the replacement case itself, specifically to avoid this flow and the app both creating one (which would produce duplicates). |

### Logic

```mermaid
flowchart TD
    T["Trigger: Remake Approval's dl_advisordecision\nchanges to Approve"] --> G["Get the related (original) Case Request"]
    G --> C["Add a new row: Case Request\n(the replacement case, status = Remake)"]
```

[Previous: Data Sources](07-data-sources.md) · [Next: Screens](09-screens.md)
