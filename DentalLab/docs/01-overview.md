# Overview

## Purpose

DentalLab Pro digitizes the dental lab's case workflow, replacing a set of standalone Dynamics 365 web resource pages (still kept in this repo under `web resource/` for reference — see [04-code-app.md](04-code-app.md)) with a single React application. It covers:

- Doctors submitting **case requests** (patient, service, teeth, shade, due date, etc.)
- The lab tracking **production steps** per case (who's assigned, status, start/finish, delays)
- **Pouring Station** work as a simplified task queue
- **Remake approvals** — an advisor decides whether a flagged case should be remade
- **Performance** reporting — bottlenecks, technician productivity, remake trends

## Product name vs internal names

| Name | Where it appears |
|---|---|
| " Dental Lab Services Requests" (note leading space) | `power.config.json` → `appDisplayName`, i.e. what shows in the Power Apps maker portal / app list |
| **DentalLab Pro** | In-app sidebar brand name (`src/App.tsx`), what end users see |
| `dental-lab-services-requests` | This GitHub repository name |

> TODO: confirm with the Power Platform admin whether the leading-space `appDisplayName` is intentional or a typo to clean up.

## Users / roles

Access is controlled by Dataverse security roles named `Dental Lab Request-<Role>`, resolved at sign-in and mapped in code to pages and permissions. See [06-security-and-permissions.md](06-security-and-permissions.md) for the authoritative, current list and rules. In short:

- **Dentists** request and track only their own cases.
- **Advisors** additionally decide on remake requests.
- **Lab Coordinators / Technicians / Pouring Workers / Lab Supervisors** run the physical production work.
- **Admin / Manager / Senior Dentist / "read all"** roles see every case.
- **PX Team** is a read-only oversight role (sees Active Requests, cannot change anything).

## Features (by page / nav item)

| Page | Purpose |
|---|---|
| **Active Requests** (Dashboard) | List/search/filter all case requests; create a case; edit case details; flag a case for remake; reject a case; expand a row to see its live production steps and any advisor decision |
| **Production Hub** | Work queue of case steps grouped by case; open a case to fill in each step's technician, status, start/finish time, and delay justification; batch-save multiple steps at once |
| **Pouring Station** | Simple task board of pending pourings per case; mark a pouring task Done/Not Done |
| **Remake Approvals** | Queue of remake requests raised against cases; an advisor reviews case details and Approves or Rejects, with a justification (and a reason, if rejecting) |
| **Performance** | Three reports: Bottleneck Registry (steps over benchmark TAT or on hold), Technician Productivity (completion rate by technician, daily/weekly), Remake Report (all remade/failed-remake cases); each exportable to Excel |

A **"Pulse Apps"** launcher in the sidebar opens a shared cross-app navigation overlay (`pulse-shared-navigation` package) that lets users jump to other Andalusia Power Platform apps from inside this one.

> TODO: confirm what "Pulse" is at the organization level (a shared app launcher/hub?) and who owns the `pulse-shared-navigation` package (currently pulled from `github:AmrMousaa/PulseSharedNavigation#v1.1.3`).

## Environments observed

Three Dataverse environments are visible in this project's Power Platform tenant (same tenant/user used throughout):

| Environment name | URL | Used for |
|---|---|---|
| Code App Development | `org998df960.crm4.dynamics.com` | **Hosts the Code App itself** (where `pac code push` deploys to) |
| DT New | `org319b4ea9.crm4.dynamics.com` | Has been used as the app's **data** environment (dev/test) in the past |
| Live Environment | `org19eaa06a.crm4.dynamics.com` | **Current data environment** (as of this writing) — see [02-architecture.md](02-architecture.md) for why the app's code and its data live in two different environments |

> TODO: confirm the intended long-term Dev/Test/Prod mapping of these three environments with the Power Platform admin — see [07-deployment-alm.md](07-deployment-alm.md).
