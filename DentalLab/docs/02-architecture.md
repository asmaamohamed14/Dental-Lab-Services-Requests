# Architecture

## The key fact: code and data live in two different Dataverse environments

This Code App is **deployed** to one Dataverse environment ("Code App Development"), but every business table it reads and writes actually lives in a **different** Dataverse environment (currently "Live Environment"). This is a deliberate, hand-built workaround, not a Power Platform default:

- Power Apps Code Apps generate one typed per-table service per table (`src/generated/services/*`). Those generated services **always** talk to the Code App's own home environment, no matter what connection you hand them — a limitation of the generated single-environment client.
- To reach the other environment, the app instead uses the Dataverse connector's **generic, connector-level** operations (`MicrosoftDataverseService.*WithOrganization`), which accept the target environment's URL as an explicit parameter per call — the same mechanism Power Automate flows use to call "another" Dataverse environment.
- `src/lib/crossOrgDataverse.ts` wraps those generic calls into a `create/update/delete/get/getAll` object per table (`makeCrossOrgTable`), and `src/lib/crossOrgServices.ts` instantiates one such wrapper per business table. Every page imports **these** wrapped services, not the generated ones.
- The target environment is one hardcoded constant: `TARGET_ORG` in `src/lib/crossOrgDataverse.ts`. Switching which environment holds "the real data" means editing this one line, rebuilding, and redeploying — there is no admin UI toggle for it. See [07-deployment-alm.md](07-deployment-alm.md) and [09-known-issues-and-future-work.md](09-known-issues-and-future-work.md).

```mermaid
flowchart LR
    subgraph User["Signed-in user's browser"]
        App["DentalLab Pro\n(React Code App)"]
    end

    subgraph HomeEnv["Dataverse: Code App Development\n(org998df960)"]
        Hosting["Hosts/serves the Code App\n(pac code push target)"]
    end

    subgraph DataEnv["Dataverse: Live Environment\n(org19eaa06a) -- current TARGET_ORG"]
        Tables[("Case Requests, Case Steps,\nTechnicians, Pouring, Remake\nApprovals, Patients, Users, ...")]
    end

    App -- "loads app shell from" --> Hosting
    App -- "Microsoft Dataverse connector\n(...WithOrganization generic actions)" --> Tables
    Tables -- "Dataverse flows\n(see 05-power-automate-flows.md)" --> Tables
```

## Component map

```mermaid
flowchart TB
    subgraph CodeApp["This repo: DentalLab Pro (Power Apps Code App)"]
        direction TB
        AppTsx["App.tsx\n(nav + role-based page access)"]
        Dashboard["Dashboard.tsx\nActive Requests"]
        ProdHub["ProductionHub.tsx\nProduction steps"]
        Pouring["PouringStation.tsx"]
        Remake["RemakeApprovals.tsx"]
        Perf["Performance.tsx"]
        Refs["lib/refs.ts\nreference-data loader + cache"]
        Roles["lib/roles.ts\nrole resolution"]
        CrossOrg["lib/crossOrgDataverse.ts\n+ crossOrgServices.ts"]
        AppTsx --> Dashboard & ProdHub & Pouring & Remake & Perf
        Dashboard & ProdHub & Pouring & Remake & Perf --> Refs
        Dashboard & ProdHub & Pouring & Remake & Perf --> CrossOrg
        AppTsx --> Roles
        Roles --> CrossOrg
    end

    CrossOrg -->|"Microsoft Dataverse\nconnector"| Dataverse[("Dataverse\n(Live Environment)")]

    Dataverse -->|"Dataverse flows\n(triggered on column change)"| Flows["Power Automate flows\n(NOT in this repo -- see 05)"]
    Flows -->|"creates rows / sends email"| Dataverse

    CanvasApp["Canvas Power App\n(status unknown -- see Missing Info)"]
    CanvasApp -.->|"relationship unknown"| Dataverse

    Pulse["pulse-shared-navigation\n(external npm package)"]
    AppTsx -->|"'Pulse Apps' launcher"| Pulse
```

## What this repo does **not** contain

- A **Canvas Power App**. Nothing in this codebase embeds, links to, or was generated from one.
- Any **Power Automate flow definitions**. Flows are referenced only indirectly, by name, in code comments that explain behavior the app has to work around or trigger (see [05-power-automate-flows.md](05-power-automate-flows.md)).
- A local/mock database. There is no offline mode — every environment (including local `npm run dev`) talks to the live Dataverse environment over the network.
- Environment variables / `.env` files. The only "which environment" switch is the `TARGET_ORG` constant described above.

> TODO: locate and get access to the Canvas App and the Power Automate flows (if they still exist / are still in use) so `05-power-automate-flows.md` can be completed, and confirm whether the Canvas App is still active or fully replaced by this Code App.

## Request flow example: a doctor requests a case, lab completes it

```mermaid
sequenceDiagram
    participant Doctor
    participant App as DentalLab Pro (Dashboard)
    participant DV as Dataverse (Live Environment)
    participant Lab as Lab Technician (Production Hub)

    Doctor->>App: Create Case (patient, service, teeth, due date)
    App->>DV: Dl_caserequestsService.create (cross-org)
    Lab->>App: Open case in Production Hub
    App->>DV: load casesteps + reference data (cached 5 min client-side)
    Lab->>App: fill technician / status / start-finish per step (draft, unsaved)
    Lab->>App: Save
    App->>DV: Dl_casestepsService.update (per changed step)
```

## Remake flow (what the app does vs. what a Dataverse flow does)

```mermaid
sequenceDiagram
    participant App as DentalLab Pro
    participant DV as Dataverse
    participant Flow as Dataverse flow(s) (not in this repo)
    participant Advisor

    App->>DV: set dl_caserequests.dl_remakeflag = Yes
    DV->>Flow: triggers "remake approval created" flow
    Flow->>DV: creates a dl_remakeapprovalses row
    Flow-->>Advisor: (presumed) sends notification email with deep link
    Advisor->>App: open Remake Approvals (optionally via emailed link ?page=remake&approvalId=...)
    App->>DV: update dl_remakeapprovalses.dl_advisordecision (Approve/Reject)
    DV->>Flow: triggers "create replacement case" flow (on Approve)
    Flow->>DV: creates new dl_caserequests row (status = Remake)
    Note over App,DV: The Code App never creates the replacement case itself --<br/>only the Dataverse flow does, to avoid duplicates.
```

See [05-power-automate-flows.md](05-power-automate-flows.md) for exactly what is and isn't confirmed about these flows.
