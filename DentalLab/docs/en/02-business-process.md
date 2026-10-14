# 2. Business Process

The end-to-end journey of a lab case, from request to completion (and, when needed, remake).

[Back to index](index.md)

## End-to-end process

```mermaid
flowchart TD
    A[Doctor submits a Case Request] --> B[System automatically creates\nthe case's production steps\nand an initial Pouring task]
    B --> C[Lab works the Pouring task]
    C --> D[Lab works each Production Step:\ntechnician, status, start/finish time]
    D --> E{Does the case need\na remake?}
    E -- No --> F[Case marked Done]
    E -- Yes --> G[Doctor/Lab flags the case\nfor remake]
    G --> H[System automatically creates\na Remake Approval request\nand notifies the Advisor]
    H --> I{Advisor decision}
    I -- Approve --> J[System automatically creates\na replacement Case Request]
    J --> B
    I -- Reject --> K[Original case marked Rejected]
```

## What happens automatically (no manual step required)

These hand-offs are carried out by Dataverse automation (Power Automate-style flows configured directly on the data tables), not by any button in the app. See [Power Automate Flows](08-power-automate-flows.md) for the full technical detail; in plain language:

1. **The moment a case request is created**, the system looks up the steps defined for the chosen service and creates one production-step record per step, in order, plus one pouring task — so the lab never has to manually set up "what needs to happen" for a new case.
2. **The moment a case is flagged for remake**, the system creates a remake-approval record and emails the advisor that a decision is needed, including the case number — so remakes can't silently sit unnoticed.
3. **The moment an advisor approves a remake**, the system creates the replacement case automatically, copying over the original case's clinical details — so the lab doesn't have to re-type the case from scratch.
4. **Whenever a production step is flagged as delayed**, the system logs a delay follow-up record and sends a notification — so delays are visible as they happen, not discovered later.

## Where the application comes in

The application itself is where every *human* decision and every piece of day-to-day tracking happens: creating the original request, filling in production step details, deciding Approve/Reject on a remake, marking pouring tasks done, and reviewing performance reports. The automation above exists specifically to remove the hand-off work *between* those human steps.

## Before and after

| | Before (standalone web resource pages) | After (DentalLab Pro) |
|---|---|---|
| Where the workflow lived | Several separate HTML pages embedded in Dynamics 365 forms | One application, one consistent interface |
| Setting up a new case's steps | Manual | Automatic, the moment the case is created |
| Notifying an advisor about a remake | Manual follow-up | Automatic email the moment the flag is set |
| Creating the replacement case after an approved remake | Manual re-entry | Automatic, copying the original case's details |
| Performance reporting | Assembled separately, outside the workflow tool | Built into the app (Bottleneck Registry, Technician Productivity, Remake Report), exportable to Excel |
| Who can do what | Not centrally enforced in the UI | Enforced per page/action based on the signed-in user's Dataverse security role |

[Previous: Executive Summary](01-executive-summary.md) · [Next: Roles and Permissions](03-roles-and-permissions.md)
