# Deployment / ALM

## How deployment actually works today

This Code App is deployed with the Power Platform CLI (`pac`), **not** by importing a conventional solution `.zip`. There is exactly one deployment command, run against whichever environment is currently registered in `power.config.json`:

```bash
npx tsc -b --noEmit      # 1. typecheck
npm run build            # 2. build -> ./dist
pac auth select --index 1   # 3. make sure the right auth profile is active (see below)
pac code push            # 4. upload ./dist to the Power Platform environment
```

`pac code push` reads `power.config.json` for `appId` and `environmentId` and uploads the built `./dist` folder as that Code App's content. There is no separate "promote to next environment" step observed in this project — deploying to a different environment means **changing `power.config.json`'s `environmentId`/`appId`** (or working from a differently-configured clone) and running `pac code push` again.

> TODO: confirm with the Power Platform admin whether a formal multi-stage (Dev → Test → Prod) solution-based ALM pipeline is intended for Code Apps in this tenant, since nothing like that exists in this repo today — everything observed was a direct push to a single environment.

## `pac auth` profiles — the step that's easy to forget

Multiple `pac auth` profiles exist for this tenant/user, one per Dataverse environment:

| Index | Name | Environment URL | Role in this project |
|---|---|---|---|
| `[1]` | Code App Development | `org998df960.crm4.dynamics.com` | **The Code App's home environment — always select this before `pac code push`** |
| `[2]` | DT New | `org319b4ea9.crm4.dynamics.com` | A data environment this app has pointed `TARGET_ORG` at in the past |
| `[3]` | Live Environment | `org19eaa06a.crm4.dynamics.com` | The data environment `TARGET_ORG` currently points at |

**Why this matters:** running other `pac`/diagnostic commands in between can silently switch the active auth profile away from "Code App Development." Always run `pac auth select --index 1` immediately before `pac code push`, every time — don't assume the profile from an earlier session is still active.

```bash
pac auth list     # see which profile is active (marked with *)
pac auth select --index 1
```

## Switching which environment holds the data (`TARGET_ORG`)

The app's **data** environment is not configured through `power.config.json`, auth profiles, or any admin setting — it's a single hardcoded constant:

```ts
// src/lib/crossOrgDataverse.ts
export const TARGET_ORG = 'https://org19eaa06a.crm4.dynamics.com';
// export const TARGET_ORG = 'https://org319b4ea9.crm4.dynamics.com';
```

To point the app at a different Dataverse environment's data:

1. Edit this constant (the commented-out line shows the previous value, kept for quick rollback).
2. `npx tsc -b --noEmit && npm run build`
3. `pac auth select --index 1` (this is about **where the Code App is hosted**, unrelated to `TARGET_ORG`, but still required before pushing)
4. `pac code push`

**Every one of the tables listed in [03-data-and-connectors.md](03-data-and-connectors.md) must exist, with matching schema (field names and types), in whichever environment `TARGET_ORG` points to** — including any custom columns added later, like `dl_technicians.dl_technicianname`. A mismatch doesn't throw a visible error; see [08-troubleshooting.md](08-troubleshooting.md).

Also confirm before switching:
- The signed-in users have a Dataverse security role with the right table privileges **in that environment** (see [06-security-and-permissions.md](06-security-and-permissions.md)).
- The data (patients, technicians, cases, etc.) actually exists there — switching environments can make the app "work" but show an empty/wrong dataset.

## Versioning

There is no version number tracked in the app itself (`package.json` still has the Vite template default `"version": "0.0.0"`). Releases are tracked only by git commit history (as of this handover, hosted at `https://github.com/asmaamohamed14/Dental-Lab-Services-Requests`, private repo) and by whatever `pac code push` run most recently succeeded against each environment.

> TODO: decide on a versioning scheme (e.g. bump `package.json` version per release, tag releases in git) if this isn't tracked elsewhere already.

## Rollback

No automated rollback mechanism exists. To roll back:
1. `git checkout` the previous known-good commit (or `git revert` the bad one).
2. Rebuild (`npm run build`) and `pac code push` again.

There is no evidence of Power Platform environment-level app versioning/history being used for rollback in this project — confirm if that capability is available and preferred instead.
