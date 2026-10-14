# 10. Roles and Permissions — Technical

[Back to index](index.md)

## Two separate enforcement layers

1. **Dataverse security roles and table privileges** (configured in Dataverse, outside this repository) — the real, server-enforced permission layer. Governs whether a given user's API calls to Dataverse succeed at all.
2. **In-app role-based UI gating** (`src/App.tsx` + `src/lib/roles.ts`) — hides navigation items and actions based on the signed-in user's Dataverse security role *names*. This is a UI convenience layer; it does not by itself restrict what Dataverse will accept from that user's own session.

**Both layers must stay in sync.** A role-matrix spreadsheet mapping each role to View/Edit/View-All per table is maintained outside this repository and is the authoritative source for configuring layer 1; see [Open Questions](../internal/open-questions.md) for its location.

## How role names map to code

Roles are named `Dental Lab Request-<Role>` in Dataverse. `src/lib/roles.ts` strips that prefix, lowercases the remainder, and matches it against a fixed keyword list. Dataverse's built-in **System Administrator** role is matched exactly (not as a keyword) and always grants full access.

### Page access (`src/App.tsx`)

```ts
const PAGE_ACCESS_BY_ROLE_KEYWORD = [
  { keyword: 'admin',          pages: ALL_PAGES },
  { keyword: 'manager',        pages: ALL_PAGES },
  { keyword: 'readall',        pages: ALL_PAGES },
  { keyword: 'seniordentist',  pages: ['dashboard'] },
  { keyword: 'dentist',        pages: ['dashboard'] },
  { keyword: 'advisor',        pages: ['dashboard', 'remake'] },
  { keyword: 'labsupervisor',  pages: ['dashboard', 'pouring', 'production'] },
  { keyword: 'labcoordinator', pages: ['pouring', 'production'] },
  { keyword: 'labtechnician',  pages: ['pouring', 'production'] },
  { keyword: 'pouringworker',  pages: ['pouring'] },
  { keyword: 'pxteam',         pages: ['dashboard'] },
];
```

A user holding multiple roles is granted the **union** of every matching row's pages.

### Case visibility (`src/lib/roles.ts` → `isOwnCasesOnly`)

Restricts to "own cases only" (filtered client-side in `src/pages/Dashboard.tsx` by `_dl_doctor_value`) only when the user's roles include `dentist` and **none** of `admin`, `manager`, `readall`, `seniordentist`, `advisor`, or `labsupervisor`.

### Write restriction (`src/lib/roles.ts` → `isViewOnly`)

Restricts to view-only (Create Case, Edit, Remake, and Reject actions hidden in `src/pages/Dashboard.tsx`) only when **every** role the user holds matches the `pxteam` keyword and none grants broader access.

## What each role controls, end to end

| Role keyword | Screen(s) | Table access needed | Flow interaction |
|---|---|---|---|
| `admin` / `manager` / `readall` | All | Full read (and, per the matrix, write) on every table in [Data Sources](07-data-sources.md) | Can trigger every flow (A–D) through normal use of every screen |
| `seniordentist` | Active Requests | Case Request (read/write, all records), plus its reference tables | Can trigger Flow A (create case), Flow C (remake) |
| `dentist` | Active Requests | Case Request (own records), plus its reference tables | Can trigger Flow A, Flow C (on own cases) |
| `advisor` | Active Requests, Remake Approvals | Case Request (read, all), Remake Approvals (read/write) | Decides Approve/Reject, triggering Flow D on Approve |
| `labsupervisor` | Active Requests, Pouring Station, Production Hub | Case Request (read), Case Step (read/write), Pouring (read/write), Technician (read/write) | Can trigger Flow B (delay) via Production Hub |
| `labcoordinator` / `labtechnician` | Pouring Station, Production Hub | Case Step (read/write), Pouring (read/write), Technician (read/write) | Can trigger Flow B |
| `pouringworker` | Pouring Station | Pouring (read/write) | — |
| `pxteam` | Active Requests (read only) | Case Request, Case Step, DL Services, DL Services Steps, Patient (KSA Patients), Remake Approvals, Remake Reason, Sub-Speciality, Users — **read only**, on every table | Cannot trigger any flow (no write actions available) |

## Fail-open behavior (and its implication)

If `resolveCurrentUserRoleNames()` cannot resolve the signed-in user to a Dataverse `systemusers` record, or that user's session cannot read the `Role`/`systemuserroles` tables, the function returns an empty list. Both `App.tsx` and `Dashboard.tsx` treat an empty/unresolved role list as **unrestricted** rather than as "no access" — logging a `console.warn` prefixed `[roles]` but never blocking the user.

**Implication:** a Dataverse privilege gap on the `Role` table for a given user does not surface as a visible error to that user or an administrator — it surfaces as that user silently having full, unrestricted access to the app. This is flagged as a design decision worth revisiting in [Future Enhancements](12-roadmap.md).

[Previous: Screens](09-screens.md) · [Next: Deployment](11-deployment.md)
