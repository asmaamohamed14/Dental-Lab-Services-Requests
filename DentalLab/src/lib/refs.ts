/**
 * Client-side lookup resolution.
 *
 * The Code App SDK's retrieve calls do NOT return the denormalised lookup-name
 * columns (`dl_doctorname`, `dl_patientksaname`, `dl_stepname`, …) that the
 * original web resources got from `Xrm.WebApi` formatted-value annotations.
 * They DO return the raw foreign-key columns (`_dl_doctor_value`, …), so we load
 * each referenced table once and join by id here.
 */
import {
  Opd_ksapatientsesService,
  Dl_patientsService,
  SystemusersService,
  Dl_dlservicesesService,
  Dl_dlservicesstepsesService,
  Dl_subspecialitiesService,
  Dl_techniciansService,
  Dl_delayreasonsService,
  Dl_remakereasonsService,
  Dl_caserequestsService,
} from './crossOrgServices';
import type { Opd_ksapatientses } from '../generated/models/Opd_ksapatientsesModel';
import type { Dl_patients } from '../generated/models/Dl_patientsModel';
import type { Systemusers } from '../generated/models/SystemusersModel';
import type { Dl_dlserviceses } from '../generated/models/Dl_dlservicesesModel';
import type { Dl_dlservicesstepses } from '../generated/models/Dl_dlservicesstepsesModel';
import type { Dl_subspecialities } from '../generated/models/Dl_subspecialitiesModel';
import type { Dl_technicians } from '../generated/models/Dl_techniciansModel';
import type { Dl_delayreasons } from '../generated/models/Dl_delayreasonsModel';
import type { Dl_remakereasons } from '../generated/models/Dl_remakereasonsModel';
import type { Dl_caserequests } from '../generated/models/Dl_caserequestsModel';
import { safeRows, indexBy, MAX_PAGE, choiceValuesToTeeth } from './dv';

export interface Refs {
  patients: Map<string, Opd_ksapatientses>;
  patients2: Map<string, Dl_patients>;
  users: Map<string, Systemusers>;
  services: Map<string, Dl_dlserviceses>;
  serviceSteps: Map<string, Dl_dlservicesstepses>;
  specialities: Map<string, Dl_subspecialities>;
  technicians: Map<string, Dl_technicians>;
  delayReasons: Map<string, Dl_delayreasons>;
  remakeReasons: Map<string, Dl_remakereasons>;
  cases: Map<string, Dl_caserequests>;
}

export type RefKey = keyof Refs;

function emptyRefs(): Refs {
  return {
    patients: new Map(),
    patients2: new Map(),
    users: new Map(),
    services: new Map(),
    serviceSteps: new Map(),
    specialities: new Map(),
    technicians: new Map(),
    delayReasons: new Map(),
    remakeReasons: new Map(),
    cases: new Map(),
  };
}

/* ---------- fetchers: pull each lookup table, indexed by id ----------
 * `select` keeps the payload to the columns the resolvers actually use — a
 * fraction of the full row — so these come back much faster. `safeRows`
 * degrades a failed lookup to an empty map instead of failing the page. */
const PATIENT_SELECT = [
  'opd_ksapatientsid',
  'opd_patientname',
  'cr18c_patientbu',
  'opd_patientcode',
  'opd_phonenumber',
];

/**
 * `opd_ksapatientses` is the hospital-wide patient master table — shared
 * across every app in the organization, not just this one — and can hold
 * tens of thousands of rows regardless of how many dental lab cases exist.
 * Every dental case references at most one patient, so there is never a
 * reason to pull the whole table: fetch only the specific ids the already-
 * loaded cases actually reference, chunked to keep each $filter a reasonable
 * length. (This fetcher used to run with no filter at all, paging through
 * the entire table on every single page load — the single largest cause of
 * slow initial loads once the case data itself was trimmed down.)
 */
async function fetchPatientsByIds(ids: Iterable<string>): Promise<Refs['patients']> {
  return fetchByIds<Opd_ksapatientses>(ids, 'opd_ksapatientsid', (filter) =>
    safeRows(Opd_ksapatientsesService.getAll({ select: PATIENT_SELECT, filter })),
  );
}

/** Fetch only the rows whose primary key is in `ids`, chunked so each $filter stays a reasonable length. */
async function fetchByIds<T>(
  ids: Iterable<string>,
  idField: keyof T & string,
  getAll: (filter: string) => Promise<T[]>,
): Promise<Map<string, T>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return new Map();
  const CHUNK = 50;
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += CHUNK) chunks.push(unique.slice(i, i + CHUNK));
  const maps = await Promise.all(
    chunks.map(async (chunk) => {
      const filter = chunk.map((id) => `${idField} eq ${id}`).join(' or ');
      return indexBy(await getAll(filter), idField);
    }),
  );
  const merged = new Map<string, T>();
  for (const m of maps) for (const [id, row] of m) merged.set(id, row);
  return merged;
}

const USER_SELECT = [
  'systemuserid',
  'fullname',
  'azureactivedirectoryobjectid',
  'domainname',
  'internalemailaddress',
];

/**
 * Only the Users rows with the given ids — for pages that just need display
 * names for the users their records reference (e.g. each case's Doctor).
 * The full `'users'` ref pulls every user in the environment (the whole
 * organization, not just this app's users), and on a cold start — first open
 * or a browser refresh, when the in-memory cache below is still empty — the
 * page can't render until that entire download finishes. That's why the
 * first load was slow while switching pages afterwards (cache warm) wasn't.
 */
export async function loadUsersByIds(
  ids: Iterable<string | undefined | null>,
): Promise<Refs['users']> {
  return fetchByIds<Systemusers>(
    [...ids].filter((id): id is string => !!id),
    'systemuserid',
    (filter) => safeRows(SystemusersService.getAll({ select: USER_SELECT, filter })),
  );
}

const fetchers: Record<Exclude<RefKey, 'patients'>, () => Promise<Refs[RefKey]>> = {
  patients2: async () =>
    indexBy(
      await safeRows(
        Dl_patientsService.getAll({
          select: ['dl_patientid', 'dl_patientname', 'dl_name'],
          maxPageSize: MAX_PAGE,
        }),
      ),
      'dl_patientid',
    ),
  users: async () =>
    indexBy(
      await safeRows(
        SystemusersService.getAll({
          select: USER_SELECT,
          maxPageSize: MAX_PAGE,
        }),
      ),
      'systemuserid',
    ),
  services: async () =>
    indexBy(
      await safeRows(
        Dl_dlservicesesService.getAll({
          select: ['dl_dlservicesid', 'dl_name'],
          maxPageSize: MAX_PAGE,
        }),
      ),
      'dl_dlservicesid',
    ),
  serviceSteps: async () =>
    indexBy(
      await safeRows(
        Dl_dlservicesstepsesService.getAll({
          select: ['dl_dlservicesstepsid', 'dl_stepname', 'dl_name', 'dl_sequencenumber'],
          maxPageSize: MAX_PAGE,
        }),
      ),
      'dl_dlservicesstepsid',
    ),
  specialities: async () =>
    indexBy(
      await safeRows(
        Dl_subspecialitiesService.getAll({
          select: ['dl_subspecialityid', 'dl_name'],
          maxPageSize: MAX_PAGE,
        }),
      ),
      'dl_subspecialityid',
    ),
  technicians: async () =>
    indexBy(
      await safeRows(
        Dl_techniciansService.getAll({
          select: ['dl_technicianid', 'dl_name', '_dl_technicianname_value'],
          maxPageSize: MAX_PAGE,
        }),
      ),
      'dl_technicianid',
    ),
  delayReasons: async () =>
    indexBy(
      await safeRows(
        Dl_delayreasonsService.getAll({
          select: ['dl_delayreasonid', 'dl_reason', 'dl_reasoncategory'],
          maxPageSize: MAX_PAGE,
        }),
      ),
      'dl_delayreasonid',
    ),
  remakeReasons: async () =>
    indexBy(
      await safeRows(
        Dl_remakereasonsService.getAll({
          select: ['dl_remakereasonid', 'dl_reason'],
          maxPageSize: MAX_PAGE,
        }),
      ),
      'dl_remakereasonid',
    ),
  // cases feed many screens with many columns — fetch the full row, never cache
  cases: async () =>
    indexBy(
      await safeRows(Dl_caserequestsService.getAll({ maxPageSize: MAX_PAGE })),
      'dl_caserequestid',
    ),
};

/* Reference tables barely change during a session, so cache them: switching
 * pages then reuses the maps instead of re-downloading every lookup. `cases`
 * is excluded (it changes on every save) and always re-fetched. */
const REF_TTL_MS = 5 * 60_000;
const NO_CACHE: ReadonlySet<RefKey> = new Set(['cases']);
const cache = new Map<RefKey, { at: number; value: Refs[RefKey] }>();

export function clearRefsCache(): void {
  cache.clear();
}

/**
 * `patientIds` is required whenever `'patients'` is in `keys` — see
 * `fetchPatientsByIds` above for why there's no "just fetch them all"
 * fallback. Pass every `_dl_patientksa_value` the caller already has on hand
 * (from cases it loaded itself, or from this same call's `refs.cases`).
 */
export async function loadRefs(
  keys: RefKey[],
  opts: { patientIds?: Iterable<string | undefined | null> } = {},
): Promise<Refs> {
  const refs = emptyRefs();
  const assign = (key: RefKey, value: Refs[RefKey]) => {
    (refs as unknown as Record<string, unknown>)[key] = value;
  };
  await Promise.all(
    keys.map(async (key) => {
      if (key === 'patients') {
        const ids = opts.patientIds
          ? ([...opts.patientIds].filter((id): id is string => !!id))
          : [];
        assign('patients', await fetchPatientsByIds(ids));
        return;
      }
      const cached = cache.get(key);
      if (cached && !NO_CACHE.has(key) && Date.now() - cached.at < REF_TTL_MS) {
        assign(key, cached.value);
        return;
      }
      const value = await fetchers[key]();
      assign(key, value);
      if (!NO_CACHE.has(key)) cache.set(key, { at: Date.now(), value });
    }),
  );
  return refs;
}

/* ---------- resolvers ---------- */

interface PatientRefFields {
  _dl_patientksa_value?: string;
  _dl_patientname_value?: string;
  _dl_opd_ksapatients_value?: string;
}

export function patientName(refs: Refs, rec: PatientRefFields | undefined): string {
  if (!rec) return 'N/A';
  const ksaId = rec._dl_patientksa_value || rec._dl_opd_ksapatients_value;
  const ksa = ksaId ? refs.patients.get(ksaId) : undefined;
  if (ksa?.opd_patientname) return ksa.opd_patientname;
  const altId = rec._dl_patientname_value;
  const alt = altId ? refs.patients2.get(altId) : undefined;
  return alt?.dl_patientname || alt?.dl_name || 'N/A';
}

export function patientCode(refs: Refs, rec: PatientRefFields | undefined): string {
  if (!rec) return '';
  const id = rec._dl_patientksa_value || rec._dl_opd_ksapatients_value;
  const p = id ? refs.patients.get(id) : undefined;
  return p?.opd_patientcode || '';
}

export function patientMeta(refs: Refs, rec: PatientRefFields | undefined): string {
  if (!rec) return '';
  const id = rec._dl_patientksa_value || rec._dl_opd_ksapatients_value;
  const p = id ? refs.patients.get(id) : undefined;
  if (!p) return '';
  return [p.opd_patientcode, p.opd_phonenumber].filter(Boolean).join(' | ');
}

/**
 * Step names in the data usually start with their own enumerator — "1)invest",
 * "1. invest", "a) investing", "A - ...". The UI shows a separate "Step N" pill,
 * so strip that leading marker to avoid the duplicate number/letter.
 */
export function cleanStepName(name: string | undefined): string {
  if (!name) return '';
  const stripped = name.replace(/^\s*(?:\d{1,3}|[A-Za-z])\s*[).:\-–—]\s*/, '').trim();
  return stripped || name.trim();
}

export function stepName(refs: Refs, stepValueId: string | undefined, fallback?: string): string {
  const s = stepValueId ? refs.serviceSteps.get(stepValueId) : undefined;
  return cleanStepName(s?.dl_stepname || s?.dl_name || fallback) || 'Step';
}

export function stepSeq(refs: Refs, stepValueId: string | undefined): number {
  const s = stepValueId ? refs.serviceSteps.get(stepValueId) : undefined;
  return s?.dl_sequencenumber ?? 0;
}

export function userName(refs: Refs, id: string | undefined): string {
  return (id && refs.users.get(id)?.fullname) || 'N/A';
}

export function serviceName(refs: Refs, id: string | undefined): string {
  return (id && refs.services.get(id)?.dl_name) || 'N/A';
}

export function specialityName(refs: Refs, id: string | undefined): string {
  return (id && refs.specialities.get(id)?.dl_name) || 'N/A';
}

/**
 * A technician's display name prefers the name of the Users record their
 * Technician row is linked to (`dl_technicianname`, a lookup to Users added
 * so technicians can be searched/identified by their actual user account),
 * falling back to the Technician table's own `dl_name` text field for rows
 * that don't have that link set.
 */
export function technicianName(refs: Refs, id: string | undefined): string {
  if (!id) return 'Unassigned';
  const t = refs.technicians.get(id);
  if (!t) return 'Unassigned';
  const linkedUserId = t._dl_technicianname_value;
  const linkedUserName = linkedUserId ? refs.users.get(linkedUserId)?.fullname : undefined;
  return linkedUserName || t.dl_name || 'Unassigned';
}

export function delayReasonName(refs: Refs, id: string | undefined): string {
  return (id && refs.delayReasons.get(id)?.dl_reason) || '';
}

export function remakeReasonName(refs: Refs, id: string | undefined): string {
  return (id && refs.remakeReasons.get(id)?.dl_reason) || '';
}

export function caseName(refs: Refs, id: string | undefined): string {
  return (id && refs.cases.get(id)?.dl_name) || '';
}

export function caseRecord(refs: Refs, id: string | undefined): Dl_caserequests | undefined {
  return id ? refs.cases.get(id) : undefined;
}

export function teethLabel(values: Array<string | number> | undefined): string {
  const t = choiceValuesToTeeth(values);
  return t.length ? t.join(', ') : 'N/A';
}
