# 1. Executive Summary

A one-page summary of what this application is and why it exists.

[Back to index](index.md)

## Purpose

**DentalLab Pro** (internally registered as "Dental Lab Services Requests") is a Power Apps Code App that runs the dental lab's entire case workflow in one place: a doctor submits a case request, the lab executes it through a sequence of tracked production steps, remakes go through a formal advisor approval, and leadership reviews lab performance — all from a single application, backed by Microsoft Dataverse.

**Live application:** [Open DentalLab Pro](https://apps.powerapps.com/play/e/cd78a59b-e16f-e4aa-b0a1-8e450a70ed56/app/5db3b879-1e28-4125-87ae-b11f1f3f23b4)

## The business problem it solves

Before this application, the same process was handled through a set of separate, standalone HTML/JavaScript pages embedded in Dynamics 365 forms (still kept in this repository, under `web resource/`, for historical reference). That approach meant:

- Case tracking, production steps, pouring tasks, remake decisions, and performance reporting were disconnected experiences rather than one coherent application.
- Any change to the look, feel, or logic of the workflow required editing standalone web resource files directly inside Dynamics 365 forms.

DentalLab Pro consolidates all of this into a single, purpose-built application with one consistent design, one data model, and one deployment process.

## Who uses it

| Audience | What they get from the app |
|---|---|
| Dentists | Submit case requests and track their own cases to completion |
| Advisors | Review and decide on remake requests |
| Lab Supervisors, Coordinators, Technicians, Pouring Workers | Run the day-to-day production floor: pouring tasks and per-step production tracking |
| Managers / Senior Dentists / Admins | Full visibility across all cases |
| PX Team | Read-only oversight of all case requests |

See [Roles and Permissions](03-roles-and-permissions.md) for the complete breakdown.

## Value delivered

- **One system instead of several disconnected pages** — case requests, production tracking, pouring, remake approvals, and performance reporting now share one data model and one consistent interface.
- **Automatic hand-offs between steps**, carried out by Dataverse automation rather than manual follow-up: when a case is created, its production steps and initial pouring task are generated automatically (see [Power Automate Flows](08-power-automate-flows.md)); when a case is flagged for remake, an approval request and advisor notification are created automatically; when an advisor approves a remake, the replacement case is created automatically.
- **Role-appropriate access** so each person only sees the pages and actions relevant to their job, reducing accidental changes to data outside someone's responsibility.
- **Built-in performance reporting** (bottleneck registry, technician productivity, remake trends) that previously required manually assembling data from multiple places.

> **Note:** This summary reports only what is verifiable from the application and its configuration. No throughput, time-saved, or accuracy metrics are claimed, since no baseline "before" measurements exist in this codebase to compare against.

[Previous](index.md) · [Next: Business Process](02-business-process.md)
