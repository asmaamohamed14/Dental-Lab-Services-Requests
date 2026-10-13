/**
 * Drop-in replacements for the generated per-table services, wired to write and
 * read the OTHER Dataverse environment (see `crossOrgDataverse.ts` for why the
 * generated services can't do this themselves). Each export below has the same
 * `create` / `update` / `delete` / `get` / `getAll` shape as its generated
 * counterpart (e.g. `Dl_caserequestsService`), so pages only need to change their
 * import statement — not any call sites.
 *
 * Table -> entity set (plural logical name) mapping comes from
 * `.power/schemas/dataverse/*.Schema.json` (`x-ms-dataverse-entityset`).
 */
import { makeCrossOrgTable } from './crossOrgDataverse';

import type { Dl_caserequests, Dl_caserequestsBase } from '../generated/models/Dl_caserequestsModel';
import type { Dl_casesteps, Dl_casestepsBase } from '../generated/models/Dl_casestepsModel';
import type { Dl_remakeapprovalses, Dl_remakeapprovalsesBase } from '../generated/models/Dl_remakeapprovalsesModel';
import type { Dl_subspecialities, Dl_subspecialitiesBase } from '../generated/models/Dl_subspecialitiesModel';
import type { Dl_dlserviceses, Dl_dlservicesesBase } from '../generated/models/Dl_dlservicesesModel';
import type { Dl_remakereasons, Dl_remakereasonsBase } from '../generated/models/Dl_remakereasonsModel';
import type { Opd_ksapatientses, Opd_ksapatientsesBase } from '../generated/models/Opd_ksapatientsesModel';
import type { Systemusers, SystemusersBase } from '../generated/models/SystemusersModel';
import type { Dl_pourings, Dl_pouringsBase } from '../generated/models/Dl_pouringsModel';
import type { Dl_patients, Dl_patientsBase } from '../generated/models/Dl_patientsModel';
import type { Dl_dlservicesstepses, Dl_dlservicesstepsesBase } from '../generated/models/Dl_dlservicesstepsesModel';
import type { Dl_technicians, Dl_techniciansBase } from '../generated/models/Dl_techniciansModel';
import type { Dl_delayreasons, Dl_delayreasonsBase } from '../generated/models/Dl_delayreasonsModel';
import type { Role, RoleBase } from '../generated/models/RoleModel';

export const Dl_caserequestsService = makeCrossOrgTable<Dl_caserequests, Omit<Dl_caserequestsBase, 'dl_caserequestid'>>(
  'dl_caserequests',
  ['dl_tooth21'],
);

export const Dl_casestepsService = makeCrossOrgTable<Dl_casesteps, Omit<Dl_casestepsBase, 'dl_casestepid'>>(
  'dl_casesteps',
);

export const Dl_remakeapprovalsesService = makeCrossOrgTable<
  Dl_remakeapprovalses,
  Omit<Dl_remakeapprovalsesBase, 'dl_remakeapprovalsid'>
>('dl_remakeapprovalses');

export const Dl_subspecialitiesService = makeCrossOrgTable<
  Dl_subspecialities,
  Omit<Dl_subspecialitiesBase, 'dl_subspecialityid'>
>('dl_subspecialities');

export const Dl_dlservicesesService = makeCrossOrgTable<Dl_dlserviceses, Omit<Dl_dlservicesesBase, 'dl_dlservicesid'>>(
  'dl_dlserviceses',
);

export const Dl_remakereasonsService = makeCrossOrgTable<
  Dl_remakereasons,
  Omit<Dl_remakereasonsBase, 'dl_remakereasonid'>
>('dl_remakereasons');

export const Opd_ksapatientsesService = makeCrossOrgTable<
  Opd_ksapatientses,
  Omit<Opd_ksapatientsesBase, 'opd_ksapatientsid'>
>('opd_ksapatientses');

export const SystemusersService = makeCrossOrgTable<Systemusers, Omit<SystemusersBase, 'systemuserid'>>(
  'systemusers',
  ['and_tag'],
);

export const Dl_pouringsService = makeCrossOrgTable<Dl_pourings, Omit<Dl_pouringsBase, 'dl_pouringid'>>(
  'dl_pourings',
);

export const Dl_patientsService = makeCrossOrgTable<Dl_patients, Omit<Dl_patientsBase, 'dl_patientid'>>(
  'dl_patients',
);

export const Dl_dlservicesstepsesService = makeCrossOrgTable<
  Dl_dlservicesstepses,
  Omit<Dl_dlservicesstepsesBase, 'dl_dlservicesstepsid'>
>('dl_dlservicesstepses');

export const Dl_techniciansService = makeCrossOrgTable<Dl_technicians, Omit<Dl_techniciansBase, 'dl_technicianid'>>(
  'dl_technicians',
);

export const Dl_delayreasonsService = makeCrossOrgTable<
  Dl_delayreasons,
  Omit<Dl_delayreasonsBase, 'dl_delayreasonid'>
>('dl_delayreasons');

// Dataverse's built-in Security Roles table (not app-specific) — read-only use
// here, for role-based access checks (see lib/roles.ts).
export const RoleService = makeCrossOrgTable<Role, Omit<RoleBase, 'roleid'>>('roles');
