# 12. Future Enhancements

[Back to index](index.md)

Opportunities identified while documenting the current system, framed as planned improvements rather than defects.

| # | Enhancement | Benefit |
|---|---|---|
| 1 | Correct the duplicate-trigger behavior on the Remake Approval flow (Flow C) at the source, then retire the client-side duplicate-hiding logic in Remake Approvals. | A single, clean source of truth for pending remake requests, with one less workaround to maintain in the app. |
| 2 | Move the data environment target (`TARGET_ORG`) out of a hardcoded source file and into a setting that can be changed without a rebuild/redeploy. | Safer, faster environment promotion with less risk of a stale or mismatched deployment. |
| 3 | Make role-resolution failures visible to an administrator (not just a browser console warning) instead of silently granting full access. | Closes the gap between "Dataverse permission issue" and "undetected over-broad access." |
| 4 | Route the Flow B and Flow C notification emails to the record's actual responsible person (e.g. the case's advisor or lab supervisor) rather than a fixed mailbox. | Notifications scale correctly as the team grows, without a manual email-address update per change. |
| 5 | Resolve the ownership and intended future of the unused generated tables (`dl_patients`, `opd_ksaserviceses`, `opd_ksavisitses`) and the write-only `dl_delayfollowups` table. | A cleaner, easier-to-reason-about data model for future contributors. |
| 6 | Introduce automated tests around the save/clear logic for Case Step fields. | Prevents regression of data-correctness issues already identified and corrected once during development. |
| 7 | Reduce initial load size (large 3D-chart and icon-set bundles) through further code-splitting or a trimmed icon set. | Faster first load, especially on constrained networks. |
| 8 | Establish a release-versioning convention (e.g. meaningful `package.json` version bumps, git tags) tied to each production deployment. | Makes it possible to tell, from the code alone, which release is live in which environment. |
| 9 | Formalize a Dev → Test → Prod promotion process for this Code App and its companion Dataverse flows, bringing the flows into source control alongside the app. | Safer, auditable releases and a single source of truth for the whole solution, not just the app. |
| 10 | Review the "Read All" role, which is currently configured with full write access despite its name implying read-only. | Avoids a role being granted broader access than its name and intended purpose suggest. |

[Previous: Deployment](11-deployment.md) · [Back to index](index.md)
