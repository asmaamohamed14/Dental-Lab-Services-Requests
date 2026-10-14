# 11. Deployment

[Back to index](index.md)

## Build and deploy

```bash
npx tsc -b --noEmit          # 1. Typecheck
npm run build                # 2. Build -> ./dist
pac auth select --index 1    # 3. Select the "Code App Development" auth profile
pac code push                # 4. Upload ./dist to Power Platform
```

`pac code push` reads `power.config.json` for the target `appId` and `environmentId` and uploads the contents of `./dist` as that Code App's package.

## Environments

| Environment | URL | Role |
|---|---|---|
| Code App Development | `org998df960.crm4.dynamics.com` | Hosts the Code App itself — the `pac code push` target. Contains a solution, `DentalLabServicesRequests`, whose only component is this Code App (registered under the hood as a Canvas App–type component carrying the built React bundle). |
| DT New | `org319b4ea9.crm4.dynamics.com` | A Dataverse environment the app's data connection has pointed to previously |
| Live Environment | `org19eaa06a.crm4.dynamics.com` | The environment the app's data connection currently points to |

> **Note:** No formal Dev → Test → Prod solution-promotion pipeline was found for this Code App — deployment today is a direct `pac code push` to a single target environment, defined by `power.config.json`. See [Open Questions](../internal/open-questions.md) for confirming the intended long-term environment strategy.

## `pac auth` profiles

Running other `pac` commands in a session can silently switch the active authentication profile. **Always** run `pac auth select` for the "Code App Development" profile immediately before `pac code push` — do not assume a profile selected earlier in the session is still active.

```bash
pac auth list     # confirm which profile is active (marked *)
```

## Switching the data environment

The app's data environment is not a `power.config.json` setting or an admin toggle — it is a single constant:

```ts
// src/lib/crossOrgDataverse.ts
export const TARGET_ORG = 'https://org19eaa06a.crm4.dynamics.com';
```

Changing it requires: edit the constant → rebuild → `pac auth select` (Code App Development) → `pac code push`. Every table in [Data Sources](07-data-sources.md) must exist, with matching field names, in whichever environment this constant points to, and users must hold an appropriate Dataverse security role there.

## Connection references

One connection reference is registered in `power.config.json`, for the Microsoft Dataverse connector (`shared_commondataserviceforapps`). It is the single connection the app's generated services use for its home environment; the cross-environment calls described in [Architecture](04-architecture.md) reuse this same underlying connector, routed at the generic-operation level to the data environment.

## How the flows are deployed

The four Dataverse flows described in [Power Automate Flows](08-power-automate-flows.md) are **not part of this Code App's deployment** — they live in, and are deployed as part of, a solution in the data environment (Live Environment), independently of `pac code push`. This documentation effort could not export or inspect that solution directly (see the note at the top of [Power Automate Flows](08-power-automate-flows.md)); deploying or modifying those flows should go through whatever solution-based ALM process is used for that environment, not through this repository.

[Previous: Roles and Permissions — Technical](10-roles-and-permissions-technical.md) · [Next: Future Enhancements](12-roadmap.md)
