# Security and Permissions

## Authentication

There is no app-level login. The app runs inside the Power Platform host, which already requires the user to be signed in with their Andalusia (Entra ID) account; the Dataverse connector reuses that same OAuth session (`authenticationType: "Oauth"` in `power.config.json`). The signed-in user is matched to a Dataverse `systemusers` record by, in order: Azure AD object id, then UPN/email, then full name (`src/lib/roles.ts` → `resolveCurrentUserRoleNames`).

## Two separate layers of permission — do not confuse them

1. **Dataverse security roles & table privileges** (configured in Dataverse, outside this repo) — the real, enforceable permission layer. This governs whether a user's API calls to Dataverse succeed at all.
2. **In-app role-based UI gating** (`src/App.tsx` + `src/lib/roles.ts`) — purely cosmetic/convenience. It hides nav items and buttons based on the user's Dataverse security role **names**, but it does **not** itself restrict what Dataverse will accept from that user's session. A user with a misconfigured Dataverse security role (too much table access) could still write data the UI never shows them a button for, by calling the connector directly.

**Both layers must be kept in sync.** The authoritative "who can do what" reference used while building this app is a shared Security Role Matrix spreadsheet (maintained outside this repo) mapping each role to View/Edit/View All per table — see [03-data-and-connectors.md](03-data-and-connectors.md) for the table list it should cover.

> TODO: link or attach the current Security Role Matrix spreadsheet here, and establish a process for keeping it and `src/App.tsx`/`src/lib/roles.ts` in sync when roles change.

## Dataverse security roles recognized by the app

All are named `Dental Lab Request-<Role>` in Dataverse. The app strips that prefix and matches the remainder (lowercased, punctuation removed) against keywords — so e.g. `Dental Lab Request-PX Team` matches the `pxteam` keyword. Dataverse's own built-in **System Administrator** role is also recognized, as an exact match only (never a loose keyword match), and always grants full access.

| Role keyword | Pages granted (`src/App.tsx`) | Case visibility | Can create/edit? |
|---|---|---|---|
| `admin` | All pages | All cases | Yes |
| `manager` | All pages | All cases | Yes |
| `readall` | All pages | All cases | Yes (not view-restricted by this rule, though the name suggests read-focused — see Known Issues) |
| `seniordentist` | Active Requests only | All cases | Yes |
| `dentist` | Active Requests only | **Own cases only** (where they're the assigned Doctor) | Yes, on their own cases |
| `advisor` | Active Requests, Remake Approvals | All cases | Yes, plus remake decisions |
| `labsupervisor` | Active Requests, Pouring Station, Production Hub | All cases | Yes |
| `labcoordinator` | Pouring Station, Production Hub | n/a (no Active Requests access) | Yes, on production data |
| `labtechnician` | Pouring Station, Production Hub | n/a | Yes, on production data |
| `pouringworker` | Pouring Station only | n/a | Yes, on pouring tasks |
| `pxteam` | Active Requests only | All cases | **No** — view-only (see below) |
| *(none matched / role lookup fails)* | All pages (fail-open) | All cases (fail-open) | Yes |

A user holding **multiple** roles gets the **union** of what each role grants — the broadest role always wins. `isOwnCasesOnly()` and `isViewOnly()` (`src/lib/roles.ts`) both explicitly return "not restricted" if the user holds *any* broader role alongside the restrictive one.

### PX Team (view-only) — exactly what's blocked

On the Active Requests page, a PX Team–only user cannot: create a case, edit case details, flag/submit a remake, reject a case, or switch an opened case out of read-only view. They can open any case and view all of its details and live production steps.

### Fail-open behavior — a deliberate but important choice

If the app cannot resolve the signed-in user's Dataverse roles at all (e.g. insufficient privilege on the `Role` table, a network error, or no match found), it does **not** lock the user out — it leaves the app fully unrestricted and logs a `console.warn` prefixed `[roles]`. This was a deliberate choice (so a Dataverse permissions problem never locks out, say, every dentist in the clinic) but it means:

- A broken or missing `Role`/`systemuserroles` read privilege for a user silently grants them the full, unrestricted app rather than failing visibly.
- There is no in-app indicator that this fail-open path was taken — only a browser console warning.

> See [09-known-issues-and-future-work.md](09-known-issues-and-future-work.md) for the implications of this and a suggestion to make it more visible.

## Data-level isolation (dentist "own cases only")

Enforced entirely client-side today: `Dashboard.tsx` fetches **all** cases from Dataverse and filters the array down to the signed-in dentist's own (`_dl_doctor_value === currentDoctor.id`) before rendering. This means a dentist's Dataverse table privilege must still be scoped appropriately (e.g. row-level security, a business unit, or an actual Dataverse "User" access level on Case Request) if "own cases only" needs to be a real security boundary rather than a UI convenience — otherwise a dentist with organization-wide read privilege could see every case's data via the network tab even though the UI only shows their own.

> TODO: confirm whether Dataverse-level record ownership/business-unit scoping for Case Request matches this "own cases only" rule, or whether it's currently UI-only.

## Sensitive data handled

Case Request and Case Step data include patient names, phone numbers, clinical descriptions, and doctor identities — i.e. health-adjacent personal data. No field-level encryption or masking is implemented in the app; this relies entirely on Dataverse-level security and the organization's existing data-handling policies.

## Secrets

No secrets, API keys, or credentials are stored in this repository. Authentication is entirely delegated to the Power Platform host and the Dataverse OAuth connection, which is configured and stored by Dataverse/Power Platform itself (the connection reference id in `power.config.json` is not a secret — it only identifies which stored connection to use).
