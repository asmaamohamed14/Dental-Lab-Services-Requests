# DentalLab Pro

A Power Apps **Code App** (React + TypeScript + Vite) that runs the dental lab's case workflow: case requests, production step tracking, pouring tasks, remake approvals, and performance reporting.

This README is the entry point. Full handover documentation lives in [`docs/`](docs/):

| Doc | What's in it |
|---|---|
| [00 — Quick Start](docs/00-quick-start.md) | 5-minute summary: what it is, who uses it, how to run it |
| [01 — Overview](docs/01-overview.md) | Purpose, users/roles, features, environments |
| [02 — Architecture](docs/02-architecture.md) | How the Code App, Dataverse, and (presumed) Power Automate flows connect |
| [03 — Data and Connectors](docs/03-data-and-connectors.md) | Every Dataverse table used, key fields, option sets, caching |
| [04 — The Code App](docs/04-code-app.md) | Tech stack, folder structure, local run, build, deploy |
| [05 — Power Automate Flows](docs/05-power-automate-flows.md) | What's known/unknown about the flows this app depends on |
| [06 — Security and Permissions](docs/06-security-and-permissions.md) | Roles, access rules, fail-open behavior |
| [07 — Deployment / ALM](docs/07-deployment-alm.md) | `pac` CLI deployment, auth profiles, switching environments |
| [08 — Troubleshooting](docs/08-troubleshooting.md) | Common errors and how to diagnose them |
| [09 — Known Issues and Future Work](docs/09-known-issues-and-future-work.md) | What's unfinished, what's risky, and the full Missing Info checklist |

## TL;DR to run it

```bash
npm install
npm run dev        # http://localhost:3000 — talks to the live Dataverse environment, no mock data
```

## TL;DR to deploy it

```bash
npx tsc -b --noEmit
npm run build
pac auth select --index 1   # "Code App Development" profile -- re-run this every time, see docs/07
pac code push
```

See [docs/00-quick-start.md](docs/00-quick-start.md) for context and [docs/07-deployment-alm.md](docs/07-deployment-alm.md) for the full procedure and gotchas.
