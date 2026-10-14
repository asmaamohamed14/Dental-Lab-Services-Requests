# Open Questions (Internal)

Everything that could not be determined with confidence from the code, configuration, git history, or the one solution export that was accessible. Not part of the shared documentation set.

## Confirm before sharing/relying on this documentation

- [ ] **Does the Live App link actually open the production app for you?**
  `https://apps.powerapps.com/play/e/cd78a59b-e16f-e4aa-b0a1-8e450a70ed56/app/5db3b879-1e28-4125-87ae-b11f1f3f23b4` was built from `power.config.json`'s `environmentId`/`appId` and matches the URL `pac code push` has reported after every deployment observed during development — but please confirm it opens correctly for a reader without development access.

## Power Automate flows

- [ ] **Exact flow names** for the four flows documented in `docs/en/08-power-automate-flows.md` — not visible in the provided screenshots (no title bar captured) and not recoverable from this repository or from the one solution this account could export (it contains no flows). Labeled descriptively (Flow A–D) instead.
- [ ] **Flow ownership** — who created/maintains each of the four flows.
- [ ] **Exact error-handling/retry configuration** for each flow — not visible in the provided screenshots.
- [ ] **Root cause of Flow C's confirmed double-trigger behavior** — worth investigating directly in the flow's run history and trigger configuration.
- [ ] **Why Flow B and Flow C's notification emails go to a specific named mailbox** (`Asmaa.AbdElFadeel@andalusiagroup.net`, visible in the provided screenshots) rather than a dynamically resolved role/person — confirm whether this is a deliberate interim configuration (e.g. during build/testing) or needs to be corrected before/for production use.
- [ ] **Access to list/export solutions in "Live Environment"** (`org19eaa06a.crm4.dynamics.com`) — the account used for this documentation effort lacks the `prvReadPublisher` privilege there, so the flows' actual definitions could not be exported and inspected directly; everything about their logic beyond the provided screenshots is unverified.
- [ ] **What calculates `dl_casesteps.dl_tatflag` / `dl_benchmarktat` / `dl_stepdurationdays`** (used by the Bottleneck Registry report) — the app only ever reads these fields; nothing in this repository or the four documented flows sets them.

## Environments and ALM

- [ ] **Intended long-term Dev/Test/Prod mapping** of the three Dataverse environments observed (Code App Development, DT New, Live Environment).
- [ ] **Whether a formal, solution-based ALM/promotion pipeline is wanted** for this Code App and its flows — none was found; today's process is a direct `pac code push` to one target environment.
- [ ] **Versioning scheme** — `package.json` still reads the Vite template default `"version": "0.0.0"`; this was used verbatim on the documentation cover pages per instruction, but a real version number/scheme should be adopted.

## Data model

- [ ] **Are `dl_patients`, `opd_ksaserviceses`, `opd_ksavisitses`, or `dl_delayfollowups` used by any other application** sharing the same Dataverse environment? (`dl_delayfollowups` is written by Flow B, but never read by this Code App or, as far as this review could determine, anything else.) Needed before considering any cleanup.
- [ ] **Is the "own cases only" rule for Dentists backed by a real Dataverse-level record/business-unit security boundary**, or is it enforced only by this app's client-side filtering? If the latter, a Dentist's Dataverse table privilege may currently allow reading every case over the network even though the UI only shows their own.
- [ ] **Location of the authoritative Security Role Matrix** (the spreadsheet mapping each role to View/Edit/View-All per Dataverse table) referenced in `docs/en/10-roles-and-permissions-technical.md` — should be linked from that document once provided.
- [ ] **Is the "Read All" role intentionally configured with full write access** (as observed), or should it be view-only as its name suggests?

## Miscellaneous

- [ ] **Is the leading space in `power.config.json`'s `appDisplayName`** (`" Dental Lab Services Requests"`) intentional?
- [ ] **What is `pulse-shared-navigation` / "Pulse Apps"** at the organizational level, and who owns `github:AmrMousaa/PulseSharedNavigation`? (Referenced by the app's sidebar launcher; out of scope for this documentation otherwise.)
- [ ] **Minimum supported Node.js version** — not pinned anywhere in `package.json` (`engines` field absent); `docs/en/05-setup.md` recommends "a current LTS" without a specific minimum.
