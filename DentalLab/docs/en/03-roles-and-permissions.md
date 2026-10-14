# 3. Roles and Permissions

What each role can see and do in the application, in plain language.

[Back to index](index.md)

Access is controlled by the Dataverse security role assigned to each person (all named `Dental Lab Request-<Role>`). A person can hold more than one role; when they do, they get the combined (broadest) access of all their roles.

| Role | Pages they can open | Which cases they see | Can they create/edit? |
|---|---|---|---|
| **Admin** | Everything | All cases | Yes, everywhere |
| **Manager** | Everything | All cases | Yes, everywhere |
| **"Read All"** | Everything | All cases | Yes, everywhere *(see note below)* |
| **Senior Dentist** | Active Requests | All cases | Yes |
| **Dentist** | Active Requests | **Only their own cases** (where they are the requesting doctor) | Yes, on their own cases |
| **Advisor** | Active Requests, Remake Approvals | All cases | Yes, plus deciding remake requests |
| **Lab Supervisor** | Active Requests, Pouring Station, Production Hub | All cases | Yes |
| **Lab Coordinator** | Pouring Station, Production Hub | — | Yes, on production work |
| **Lab Technician** | Pouring Station, Production Hub | — | Yes, on production work |
| **Pouring Worker** | Pouring Station | — | Yes, on pouring tasks |
| **PX Team** | Active Requests | All cases | **No — view only.** Cannot create a case, edit a case, request a remake, or reject a case. Can open and read every case. |

> **Note:** The "Read All" role name suggests read-only access, but it is currently configured with full create/edit access, the same as Admin/Manager. If view-only access was intended for this role, it should be reviewed against the role matrix used to configure the application (see [Roles and Permissions — Technical](10-roles-and-permissions-technical.md)).

## What "own cases only" means for Dentists

A Dentist only sees and works with the cases where they are recorded as the requesting doctor. Every other role listed above with case access sees every case in the system.

## Safety behavior when a role can't be determined

If, for any reason, the application cannot determine a signed-in user's role (for example, a temporary permissions issue), it does **not** lock that person out of the app — it shows them everything, unrestricted, rather than risk blocking someone from their work. This is a deliberate choice to avoid a technical hiccup turning into a business disruption, and it is covered in more detail in [Roles and Permissions — Technical](10-roles-and-permissions-technical.md).

[Previous: Business Process](02-business-process.md) · [Next: Architecture](04-architecture.md)
