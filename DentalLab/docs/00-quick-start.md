# Quick Start (5 minutes)

## What is this?

**DentalLab Pro** is the internal web app Andalusia's dental lab uses to run the whole production lifecycle of a lab case: a doctor requests work, the lab produces it in tracked steps, remakes get an advisor's approval, and leadership reviews performance.

It is built and deployed as a **Power Apps Code App** — a React web app hosted inside Power Platform, not a Canvas App. This repository contains that Code App's source code.

> TODO: confirm whether a separate **Canvas Power App** and/or **Power Automate flows** exist for this same business process, and get this team access to them. This repo does not contain either — see [02-overview](01-overview.md) and [05-power-automate-flows.md](05-power-automate-flows.md).

## Who uses it

| Role (Dataverse security role, prefixed `Dental Lab Request-`) | What they do in the app |
|---|---|
| Dentist | Creates case requests, sees/edits only their own cases |
| Senior Dentist, Advisor, Lab Supervisor, Manager, Admin | See all cases ("Active Requests") |
| Advisor | Also approves/rejects remake requests |
| Lab Supervisor | Also works Production Hub and Pouring Station |
| Lab Coordinator, Lab Technician | Work Pouring Station and Production Hub |
| Pouring Worker | Works Pouring Station only |
| PX Team | Read-only — sees Active Requests, cannot create/edit/remake/reject |

See [06-security-and-permissions.md](06-security-and-permissions.md) for the full rule set.

## Run it locally

```bash
npm install
npm run dev
# opens http://localhost:3000
```

> Local dev still talks to the **real, live Dataverse environment** over the network (there is no local/mock database) — see [04-code-app.md](04-code-app.md).

## Build and deploy

```bash
npx tsc -b --noEmit   # typecheck
npm run build         # tsc -b && vite build -> ./dist
pac auth select --index 1   # make sure the "Code App Development" profile is active
pac code push         # deploys ./dist to the Power Platform environment
```

See [04-code-app.md](04-code-app.md) and [07-deployment-alm.md](07-deployment-alm.md) for the full procedure and gotchas (auth profile switching, environment targeting).

## Where things live

| Thing | Where |
|---|---|
| App source code | this repo, `src/` |
| App's own data (cases, steps, technicians, …) | a **separate** Dataverse environment, reached cross-environment — see [02-architecture.md](02-architecture.md) |
| Code App registration / connection references | `power.config.json` in this repo |
| Documentation | `docs/` (this folder) |

## Start here, then read in this order

1. [01-overview.md](01-overview.md) — what it does, for whom
2. [02-architecture.md](02-architecture.md) — how the pieces fit together
3. [03-data-and-connectors.md](03-data-and-connectors.md) — the data model
4. [04-code-app.md](04-code-app.md) — the code itself
5. Everything else as needed: [05](05-power-automate-flows.md), [06](06-security-and-permissions.md), [07](07-deployment-alm.md), [08](08-troubleshooting.md), [09](09-known-issues-and-future-work.md)
