# 9. Screens

[Back to index](index.md)

## Active Requests (Dashboard)

**Purpose:** The main case list — search, filter, create, edit, flag for remake, or reject a case request; expand a row to see its live production steps and any advisor decision.

**Validations / business logic:**
- A Dentist only sees cases where they are the requesting doctor; all other roles with access see every case (see [Roles and Permissions](03-roles-and-permissions.md)).
- Clicking a row opens the case read-only; an explicit "Edit" action switches to edit mode.
- The "Remake" action sets `dl_remakeflag = Yes` and captures a remake reason/notes, which triggers Flow C automatically.
- "Reject" captures a rejection reason and sets the case's status to Rejected.
- A case currently awaiting a remake decision is hidden from Production Hub (its steps belong to the attempt about to be superseded).

## Production Hub

**Purpose:** The lab's working queue, grouped by case. Each case's production steps are listed; opening a case lets the lab fill in, per step, the assigned technician, status, start/finish time, and (if delayed) a reason and justification.

**Validations / business logic:**
- Multiple steps can be filled in before a single batched Save, so the lab can work through a case's whole step list and save once.
- The "Assigned Technician" field searches the Users table directly (by name or email); picking a user who has no Technician record yet creates one automatically, linked to that user.
- Saving a step explicitly clears its technician in Dataverse if the field was emptied (rather than silently leaving the previous value in place).

## Pouring Station

**Purpose:** A simplified task board of pending pouring tasks, one per case, with a single "Done" action (with a confirmation step) per task.

**Validations / business logic:**
- Only pouring tasks that are still active and not already marked Done are shown.
- Marking a task Done also records the completion date/time.

## Remake Approvals

**Purpose:** The advisor's queue of remake requests. Opening one shows the case's clinical details (tooth, sub-speciality, service, remake reason/notes) and lets the advisor Approve or Reject with a justification; Reject additionally requires selecting a (possibly new) remake reason.

**Validations / business logic:**
- A decision, once submitted, is locked — it cannot be changed afterward through this screen.
- A duplicate pending request for the same case (see the known Flow C issue in [Power Automate Flows](08-power-automate-flows.md)) is hidden; only the earliest pending request per case is shown and actionable.
- The screen supports being opened directly to a specific request via a link containing that request's ID (the mechanism the advisor-notification email is expected to use).
- Submitting a decision updates the Remake Approval and the original Case Request's status together; it deliberately does not create the replacement case itself (Flow D does that).

## Performance

**Purpose:** Three management reports, each exportable to Excel:
- **Bottleneck Registry** — production steps that have exceeded their benchmark turnaround time or are on hold, filterable by technician and issue type.
- **Technician Productivity** — completion rate, total steps, and average per working day, by technician, for a chosen day or week.
- **Remake Report** — every case currently or previously in a remake cycle, groupable by patient to show a full remake history, searchable by case/patient/doctor/service/reason.

**Validations / business logic:**
- "Exceeding Benchmark" status is computed from a flag already present on the Case Step record (`dl_tatflag`); the app does not calculate turnaround time itself.
- Technician Productivity numbers are capped so a technician can never show as having completed more steps than were assigned to them in the selected period.

[Previous: Power Automate Flows](08-power-automate-flows.md) · [Next: Roles and Permissions — Technical](10-roles-and-permissions-technical.md)
