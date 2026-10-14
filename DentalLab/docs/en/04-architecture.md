# 4. Architecture

Technology stack, authentication, and how the pieces fit together.

[Back to index](index.md)

## Tech stack

| Layer | Technology |
|---|---|
| UI framework | React 19 + TypeScript |
| Build tool | Vite 7, via `@microsoft/power-apps-vite` |
| Power Platform SDK | `@microsoft/power-apps` (runtime), `@microsoft/power-apps-cli` (`pac code` tooling) |
| 3D rendering | `@react-three/fiber`, `@react-three/drei`, `three` (procedural 3D tooth chart) |
| Icons | Font Awesome Free, rendered as inline SVG |
| Fonts | Fontsource-bundled Inter, Outfit, JetBrains Mono |
| Cross-app navigation | `pulse-shared-navigation` (external package) |
| Data platform | Microsoft Dataverse, via the standard Dataverse connector |

No router or external state-management library is used; each page is a self-contained React component with its own local state.

## How the app uses the Power Apps SDK

This application is a **Power Apps Code App** — a standard web app (React, in this case) registered and hosted inside Power Platform, rather than built in the Canvas App low-code designer. The Power Apps SDK (`@microsoft/power-apps`) provides:

- `getContext()` — reads the signed-in user's identity and any launch parameters from the Power Apps host.
- The generated, per-table Dataverse client code under `src/generated/` (models and CRUD services), produced by the `pac code` tooling from the Dataverse schema.

## Authentication

There is no custom login screen. The app runs inside the Power Platform host, which requires the user to already be signed in with their Andalusia **Microsoft Entra ID** account. The Dataverse connector reuses that same identity (OAuth) to read and write data — the application code never handles credentials directly.

To apply role-based access, the app separately looks up the signed-in user's Dataverse `systemusers` record (matched by Azure AD object ID, then user principal name, then full name) and reads their assigned Dataverse security roles. See [Roles and Permissions — Technical](10-roles-and-permissions-technical.md).

## A key architectural decision: the app's data lives in a different environment than the app itself

This Code App is **deployed** to one Dataverse environment ("Code App Development"), but the business data it reads and writes (cases, production steps, technicians, etc.) lives in a **separate** Dataverse environment (currently "Live Environment"). This was solved by using the Dataverse connector's generic, environment-aware operations (the same mechanism Power Automate flows use to reach "another" environment) instead of the default per-table client, which can only talk to its own home environment.

```mermaid
flowchart LR
    subgraph Browser["User's browser"]
        App["DentalLab Pro\n(React Code App)"]
    end

    subgraph HomeEnv["Dataverse: Code App Development"]
        Hosting["Hosts/serves the app"]
    end

    subgraph DataEnv["Dataverse: Live Environment\n(current data environment)"]
        Tables[("Case Requests, Case Steps,\nTechnicians, Pouring,\nRemake Approvals, Patients, Users, ...")]
    end

    subgraph Flows["Power Automate / Dataverse flows\n(hosted in the data environment)"]
        F1[Case onboarding]
        F2[Delay follow-up]
        F3[Remake approval + notification]
        F4[Remake case creation]
    end

    App -- "loads app shell from" --> Hosting
    App -- "Microsoft Dataverse connector" --> Tables
    Tables -- "triggers" --> Flows
    Flows -- "creates records / sends email" --> Tables
```

See [Data Sources](07-data-sources.md) and [Power Automate Flows](08-power-automate-flows.md) for the full detail.

## Design decisions

| Decision | Why |
|---|---|
| **Power Apps Code App over Canvas App** | Gives the team a full code-first React application — standard tooling (TypeScript, npm, Vite, git), full control over UI/UX (including a custom 3D tooth chart), while still running inside Power Platform and using the standard Dataverse connector and security model. |
| **Generic cross-environment Dataverse calls instead of the default generated client** | The generated per-table client can only reach the Code App's own home environment. Since the business data must live in a separate environment, the app uses the Dataverse connector's generic `...WithOrganization` operations (the same ones Power Automate flows use) to reach it explicitly. |
| **Client-side joins instead of server-side `$expand`** | The generated Dataverse client does not support `$expand` for related records. The app fetches each small reference table (services, technicians, users, etc.) once and joins by ID in the browser, with a short in-memory cache to avoid re-fetching on every page switch. |
| **Icons as inline SVG, not an icon webfont** | The icon webfont rendered as blank boxes inside the Power Apps host; inline SVG has no such dependency. |
| **Automation logic (step generation, remake creation, notifications) in Dataverse flows, not in the app** | Keeps these hand-offs reliable and consistent regardless of which client (this app, another app, or a direct API call) changed the triggering record — the app never has to "remember" to also create the replacement case, for example. |

[Previous: Roles and Permissions](03-roles-and-permissions.md) · [Next: Setup](05-setup.md)
