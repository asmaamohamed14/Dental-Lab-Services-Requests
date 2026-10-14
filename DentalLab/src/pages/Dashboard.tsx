import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getContext } from '@microsoft/power-apps/app';
import './Dashboard.css';
import {
  Dl_caserequestsService,
  Dl_casestepsService,
  Dl_remakeapprovalsesService,
  Dl_subspecialitiesService,
  Dl_dlservicesesService,
  Dl_remakereasonsService,
  Opd_ksapatientsesService,
  SystemusersService,
} from '../lib/crossOrgServices';
import type { Dl_caserequests } from '../generated/models/Dl_caserequestsModel';
import { Dl_caserequestsdl_status } from '../generated/models/Dl_caserequestsModel';
import type { Dl_casesteps } from '../generated/models/Dl_casestepsModel';
import type { Dl_subspecialities } from '../generated/models/Dl_subspecialitiesModel';
import type { Dl_dlserviceses } from '../generated/models/Dl_dlservicesesModel';
import type { Dl_remakereasons } from '../generated/models/Dl_remakereasonsModel';
import type { Opd_ksapatientses } from '../generated/models/Opd_ksapatientsesModel';
import type { Systemusers } from '../generated/models/SystemusersModel';
import {
  rows,
  odataString,
  fmtDateTime,
  fmtDateTimeParts,
  toLocalInput,
  fromLocalInput,
  nowLocalInput,
  CASE_STATUS,
  REMAKE_FLAG,
  SHADES,
  MAX_PAGE,
  teethToChoiceValues,
  choiceValuesToTeeth,
} from '../lib/dv';
import {
  loadRefs,
  userName,
  serviceName,
  teethLabel,
  stepName,
  stepSeq,
  type Refs,
} from '../lib/refs';
import { TableSkeleton, ErrorState, Pager, DateTimeInput, Select } from '../lib/ui';
import { getUserRoles, isOwnCasesOnly, isViewOnly } from '../lib/roles';
import { useOnEscape } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { ToothChart as ToothChart2D } from './ToothChart';

const ToothChart3DLazy = lazy(() =>
  import('./ToothChart3D').then((m) => ({ default: m.ToothChart })),
);

type CaseWrite = Parameters<typeof Dl_caserequestsService.create>[0];
const PAGE_SIZE = 10;

interface StepInfo {
  loading: boolean;
  steps: Dl_casesteps[];
  decision?: { text: string; justification: string; at?: string };
}

function shadeLabel(v: number | undefined): string {
  if (v == null) return '';
  return SHADES.find((s) => s.value === v)?.label ?? '';
}

function stepStatusLabel(code: number | undefined): string {
  if (code == null) return 'New';
  return (
    { 121840000: 'Not Started', 121840001: 'In Progress', 121840002: 'Delayed', 121840003: 'Done' }[
      code
    ] ?? 'New'
  );
}

function badgeClass(c: Dl_caserequests): string {
  switch (c.dl_status) {
    case CASE_STATUS.Remake:
      return 'dl-badge-remake';
    case CASE_STATUS.FailRemake:
      return 'dl-badge-danger';
    case CASE_STATUS.Rejected:
      return 'dl-badge-rejected';
    case CASE_STATUS.Done:
      return 'dl-badge-success';
    default:
      return 'dl-badge-new';
  }
}

// A case can't be re-flagged while: it's already been superseded by an
// approved remake (FailRemake), or it has a remake request still awaiting
// an advisor's decision (dl_remakeflag stays Yes until Approve/Reject
// resolves it — see RemakeApprovals.tsx). Without this, clicking Remake
// again on a still-pending case re-fires the DL-RemakeApproval flow and
// produces a second approval row (and, once approved, a second duplicate
// case + a second pouring row).
function remakeBlockedReason(c: Dl_caserequests): string | undefined {
  if (c.dl_status === CASE_STATUS.FailRemake) {
    return 'This case has already been superseded by a remake';
  }
  if (c.dl_remakeflag === REMAKE_FLAG.Yes) {
    return 'This case already has a remake request awaiting advisor approval';
  }
  return undefined;
}

export function Dashboard() {
  const { showToast, toastNode } = useToast();
  const [cases, setCases] = useState<Dl_caserequests[]>([]);
  const [patients, setPatients] = useState<Map<string, Opd_ksapatientses>>(new Map());
  const [refs, setRefs] = useState<Refs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'new' | 'remake' | 'fail-remake' | 'rejected' | 'done'
  >('all');
  const [rejectFor, setRejectFor] = useState<{ id: string; name: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [stepCache, setStepCache] = useState<Map<string, StepInfo>>(new Map());

  // lookups for modals
  const [doctors, setDoctors] = useState<Systemusers[]>([]);
  const [subspecs, setSubspecs] = useState<Dl_subspecialities[]>([]);
  const [services, setServices] = useState<Dl_dlserviceses[]>([]);
  const [remakeReasons, setRemakeReasons] = useState<Dl_remakereasons[]>([]);
  // signed-in Power Apps user, resolved to a systemuser row (defaults the Doctor field)
  const [currentDoctor, setCurrentDoctor] = useState<{ id: string; name: string } | null>(null);

  // create/edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // clicking a row opens the form read-only (view); the explicit "Edit
  // details" action is what actually allows changes
  const [modalReadOnly, setModalReadOnly] = useState(false);
  const [ptQuery, setPtQuery] = useState('');
  const [ptResults, setPtResults] = useState<Opd_ksapatientses[]>([]);
  const [ptSelected, setPtSelected] = useState(false);
  const [form, setForm] = useState({
    patientId: '',
    patientName: '',
    doctorId: '',
    specialtyId: '',
    serviceId: '',
    priority: '1',
    status: String(CASE_STATUS.New),
    shade: String(SHADES[0].value),
    requestAt: nowLocalInput(),
    delivery: '',
    details: '',
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [teeth, setTeeth] = useState<Set<string>>(new Set());
  const [tooth3D, setTooth3D] = useState(true);
  const [remakeInfo, setRemakeInfo] = useState<{ reason: string; notes: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // remake modal
  const [remakeOpen, setRemakeOpen] = useState(false);
  const [remakeFor, setRemakeFor] = useState<Dl_caserequests | null>(null);
  const [remakeSubmitting, setRemakeSubmitting] = useState(false);
  // a ref lock, not just the `remakeSubmitting` state — state is only
  // visible to closures after a re-render, so a second submitRemake() call
  // fired in the same tick would still read a stale "not submitting" value
  const remakeSubmittingRef = useRef(false);
  const [remakeForm, setRemakeForm] = useState({
    requestAt: nowLocalInput(),
    deliveryDate: '',
    category: '',
    reasonId: '',
    shadeMod: '',
    newShade: '',
    notes: '',
  });

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [caseRows, r] = await Promise.all([
        rows(
          Dl_caserequestsService.getAll({
            // Omitting `select` returns every column on `dl_caserequests` —
            // including a dozen+ audit/ownership/yomi-name fields this page
            // never reads — for every row. On a live table with real history
            // that bloats the response enough to visibly slow first load;
            // list only the fields this page (and openEdit's prefill) uses.
            select: [
              'dl_caserequestid',
              'dl_name',
              'dl_status',
              'dl_remakeflag',
              'dl_priority',
              'dl_shade',
              'dl_requestdatetime',
              'dl_deliverydate',
              'dl_clinicaldescription',
              'dl_tooth21',
              'dl_remakereasontext',
              'dl_remakenotes',
              'createdon',
              '_dl_doctor_value',
              '_dl_patientksa_value',
              '_dl_subspeciality_value',
              '_dl_services_value',
              '_dl_remakereason_value',
            ],
            orderBy: ['createdon desc'],
            maxPageSize: MAX_PAGE,
          }),
        ),
        loadRefs(['users', 'services', 'specialities', 'serviceSteps']),
      ]);
      // Patients come from the hospital-wide KSA Patients table, which can be
      // far larger than this app's own case data — fetch only the ones these
      // cases actually reference (see fetchPatientsByIds in lib/refs.ts).
      const { patients } = await loadRefs(['patients'], {
        patientIds: caseRows.map((c) => c._dl_patientksa_value),
      });
      const fullRefs: Refs = { ...r, patients };
      setCases(caseRows);
      setPatients(patients);
      setRefs(fullRefs);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load cases');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLookups = useCallback(async () => {
    try {
      const [docs, specs, reasons] = await Promise.all([
        rows(
          SystemusersService.getAll({
            select: [
              'systemuserid',
              'fullname',
              'azureactivedirectoryobjectid',
              'domainname',
              'internalemailaddress',
            ],
            filter: 'isdisabled eq false',
            top: 200,
          }),
        ),
        rows(
          Dl_subspecialitiesService.getAll({
            select: ['dl_subspecialityid', 'dl_name'],
          }),
        ),
        rows(
          Dl_remakereasonsService.getAll({
            select: ['dl_remakereasonid', 'dl_reason', 'dl_reasoncategory'],
            top: 250,
          }),
        ),
      ]);
      setDoctors(docs);
      setSubspecs(specs);
      setRemakeReasons(reasons);
    } catch {
      /* lookups are non-fatal for the grid */
    }
  }, []);

  useEffect(() => {
    void loadCases();
    void loadLookups();
  }, [loadCases, loadLookups]);

  // resolve the signed-in Power Apps user to a systemuser row (defaults the Doctor field)
  useEffect(() => {
    const pool = new Map<string, Systemusers>();
    refs?.users.forEach((u) => pool.set(u.systemuserid, u));
    doctors.forEach((d) => pool.set(d.systemuserid, d));
    if (pool.size === 0) return;
    let cancelled = false;
    const norm = (s: string | undefined) =>
      (s ?? '')
        .toLowerCase()
        .replace(/\(.*?\)/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    void (async () => {
      try {
        const ctx = await getContext();
        const u = ctx.user ?? {};
        const oid = u.objectId?.toLowerCase().trim();
        const upn = u.userPrincipalName?.toLowerCase().trim();
        const fname = norm(u.fullName);
        if (cancelled || (!oid && !upn && !fname)) return;
        const users = [...pool.values()];
        const match =
          (oid && users.find((d) => d.azureactivedirectoryobjectid?.toLowerCase() === oid)) ||
          (upn &&
            users.find(
              (d) =>
                d.domainname?.toLowerCase() === upn ||
                d.internalemailaddress?.toLowerCase() === upn,
            )) ||
          (fname && users.find((d) => norm(d.fullname) === fname)) ||
          null;
        if (match && !cancelled) {
          setCurrentDoctor({ id: match.systemuserid, name: match.fullname ?? u.fullName ?? '' });
        }
      } catch {
        /* host without a populated context — leave the Doctor field unset */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refs, doctors]);

  // Dentist = sees/edits only cases where they're the assigned Doctor; Senior
  // Dentist and every other role with case access see all cases — see
  // lib/roles.ts isOwnCasesOnly for the exact rule (fails open on unknown roles).
  const [ownCasesOnly, setOwnCasesOnly] = useState(false);
  // PX Team = sees every case but can never create or change one — a
  // read-only oversight role (see lib/roles.ts isViewOnly).
  const [viewOnly, setViewOnly] = useState(false);
  useEffect(() => {
    if (!currentDoctor) return;
    let cancelled = false;
    void (async () => {
      const roles = await getUserRoles(currentDoctor.id);
      const names = roles.map((r) => r.name || '');
      if (!cancelled) {
        setOwnCasesOnly(isOwnCasesOnly(names));
        setViewOnly(isViewOnly(names));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentDoctor]);

  const visibleCases = useMemo(
    () => (ownCasesOnly && currentDoctor ? cases.filter((c) => c._dl_doctor_value === currentDoctor.id) : cases),
    [cases, ownCasesOnly, currentDoctor],
  );

  const remakeReasonMap = useMemo(
    () => new Map(remakeReasons.map((r) => [r.dl_remakereasonid, r.dl_reason ?? ''])),
    [remakeReasons],
  );
  const remakeReasonOf = useCallback(
    (c: Dl_caserequests): string =>
      c.dl_remakereasontext ||
      (c._dl_remakereason_value ? remakeReasonMap.get(c._dl_remakereason_value) ?? '' : ''),
    [remakeReasonMap],
  );

  useOnEscape(modalOpen, () => setModalOpen(false));
  useOnEscape(remakeOpen, () => setRemakeOpen(false));
  useOnEscape(!!rejectFor, () => setRejectFor(null));

  // if the signed-in user resolves after a fresh Create modal is already open, fill Doctor
  useEffect(() => {
    if (modalOpen && !editingId && currentDoctor) {
      setForm((f) => (f.doctorId ? f : { ...f, doctorId: currentDoctor.id }));
    }
  }, [modalOpen, editingId, currentDoctor]);

  // patient search (debounced)
  useEffect(() => {
    if (ptQuery.trim().length < 2 || ptSelected) {
      setPtResults([]);
      return;
    }
    const handle = window.setTimeout(async () => {
      try {
        const q = odataString(ptQuery.trim());
        const res = await rows(
          Opd_ksapatientsesService.getAll({
            select: [
              'opd_ksapatientsid',
              'opd_patientname',
              'cr18c_patientbu',
              'opd_patientcode',
              'opd_phonenumber',
            ],
            filter: `contains(opd_patientname,'${q}') or contains(cr18c_patientbu,'${q}') or contains(opd_patientcode,'${q}') or contains(opd_phonenumber,'${q}')`,
            top: 50,
          }),
        );
        // the source data has duplicate patient rows sharing the same name (one
        // often an incomplete stub) — collapse by name, keeping the record with
        // the most complete code/phone info
        const byName = new Map<string, Opd_ksapatientses>();
        const completeness = (p: Opd_ksapatientses) =>
          (p.opd_patientcode || p.cr18c_patientbu ? 1 : 0) + (p.opd_phonenumber ? 1 : 0);
        for (const p of res) {
          const key = (p.opd_patientname || '').trim().toLowerCase();
          const existing = key ? byName.get(key) : undefined;
          if (!key || !existing || completeness(p) > completeness(existing)) {
            byName.set(key || p.opd_ksapatientsid, p);
          }
        }
        setPtResults([...byName.values()]);
      } catch {
        setPtResults([]);
      }
    }, 350);
    return () => window.clearTimeout(handle);
  }, [ptQuery, ptSelected]);

  // service cascade
  useEffect(() => {
    if (!form.specialtyId) {
      setServices([]);
      return;
    }
    void rows(
      Dl_dlservicesesService.getAll({
        select: ['dl_dlservicesid', 'dl_name'],
        filter: `_dl_subspeciality_value eq ${form.specialtyId}`,
      }),
    )
      .then(setServices)
      .catch(() => setServices([]));
  }, [form.specialtyId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleCases.filter((c) => {
      if (statusFilter === 'new' && c.dl_status !== CASE_STATUS.New) return false;
      if (statusFilter === 'remake' && c.dl_status !== CASE_STATUS.Remake) return false;
      if (statusFilter === 'fail-remake' && c.dl_status !== CASE_STATUS.FailRemake) return false;
      if (statusFilter === 'rejected' && c.dl_status !== CASE_STATUS.Rejected) return false;
      if (statusFilter === 'done' && c.dl_status !== CASE_STATUS.Done) return false;
      if (!q) return true;
      const p = c._dl_patientksa_value ? patients.get(c._dl_patientksa_value) : undefined;
      return [
        c.dl_name,
        c.dl_patientksaname,
        p?.opd_patientname,
        p?.cr18c_patientbu,
        p?.opd_patientcode,
        p?.opd_phonenumber,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [visibleCases, patients, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(pageSafe * PAGE_SIZE, pageSafe * PAGE_SIZE + PAGE_SIZE);

  const kpi = useMemo(
    () => ({
      new: visibleCases.filter((c) => c.dl_status === CASE_STATUS.New).length,
      remake: visibleCases.filter((c) => c.dl_status === CASE_STATUS.Remake).length,
      failRemake: visibleCases.filter((c) => c.dl_status === CASE_STATUS.FailRemake).length,
      rejected: visibleCases.filter((c) => c.dl_status === CASE_STATUS.Rejected).length,
      done: visibleCases.filter((c) => c.dl_status === CASE_STATUS.Done).length,
    }),
    [visibleCases],
  );

  async function toggleRow(id: string) {
    const next = new Set(expanded);
    if (next.has(id)) {
      next.delete(id);
      setExpanded(next);
      return;
    }
    next.add(id);
    setExpanded(next);
    if (stepCache.has(id)) return;
    setStepCache((m) => new Map(m).set(id, { loading: true, steps: [] }));
    try {
      const [steps, remake] = await Promise.all([
        rows(
          Dl_casestepsService.getAll({
            filter: `_dl_case_value eq ${id}`,
          }),
        ),
        rows(
          Dl_remakeapprovalsesService.getAll({
            filter: `_dl_case_value eq ${id}`,
            orderBy: ['createdon desc'],
            top: 1,
          }),
        ),
      ]);
      const r = remake[0];
      setStepCache((m) =>
        new Map(m).set(id, {
          loading: false,
          steps: refs
            ? steps.sort(
                (a, b) => stepSeq(refs, a._dl_step_value) - stepSeq(refs, b._dl_step_value),
              )
            : steps,
          decision: r
            ? {
                text:
                  r.dl_advisordecision === 121840000
                    ? 'Approved'
                    : r.dl_advisordecision === 121840001
                      ? 'Rejected'
                      : 'Pending',
                justification: r.dl_advisorjustification || 'No justification provided.',
                at: r.dl_advisordecisionat ?? undefined,
              }
            : undefined,
        }),
      );
    } catch {
      setStepCache((m) => new Map(m).set(id, { loading: false, steps: [] }));
    }
  }

  function openCreate() {
    setEditingId(null);
    setModalReadOnly(false);
    setForm({
      patientId: '',
      patientName: '',
      doctorId: currentDoctor?.id ?? '',
      specialtyId: '',
      serviceId: '',
      priority: '1',
      status: String(CASE_STATUS.New),
      shade: String(SHADES[0].value),
      requestAt: nowLocalInput(),
      delivery: '',
      details: '',
    });
    setTeeth(new Set());
    setPtQuery('');
    setPtSelected(false);
    setRemakeInfo(null);
    setFormErrors({});
    setModalOpen(true);
  }

  function openEdit(c: Dl_caserequests, readOnly = false) {
    const pn =
      (c._dl_patientksa_value && patients.get(c._dl_patientksa_value)?.opd_patientname) || '';
    setEditingId(c.dl_caserequestid);
    setModalReadOnly(readOnly);
    setForm({
      patientId: c._dl_patientksa_value ?? '',
      patientName: pn,
      doctorId: c._dl_doctor_value ?? '',
      specialtyId: c._dl_subspeciality_value ?? '',
      serviceId: c._dl_services_value ?? '',
      priority: String(c.dl_priority ?? 1),
      status: String(c.dl_status ?? CASE_STATUS.New),
      shade: c.dl_shade != null ? String(c.dl_shade) : String(SHADES[0].value),
      requestAt: toLocalInput(c.dl_requestdatetime),
      delivery: toLocalInput(c.dl_deliverydate),
      details: c.dl_clinicaldescription ?? '',
    });
    setPtQuery(pn);
    setTeeth(new Set(choiceValuesToTeeth(c.dl_tooth21)));
    const isRemake = c.dl_remakeflag === REMAKE_FLAG.Yes || c.dl_status === CASE_STATUS.Remake;
    setRemakeInfo(
      isRemake
        ? {
            reason: c.dl_remakereasontext || '-',
            notes: c.dl_remakenotes || '',
          }
        : null,
    );
    setFormErrors({});
    setModalOpen(true);
  }

  async function submitCase() {
    const errors: Record<string, string> = {};
    if (!form.patientId) errors.patientId = 'Patient is required.';
    if (!form.doctorId) errors.doctorId = 'Doctor is required.';
    if (!form.specialtyId) errors.specialtyId = 'Sub-Speciality is required.';
    if (!form.serviceId) errors.serviceId = 'Service is required.';
    if (!form.delivery) {
      errors.delivery = 'Delivery Date is required.';
    } else if (form.requestAt && new Date(form.delivery) < new Date(form.requestAt)) {
      errors.delivery = 'Delivery date cannot be before the request date.';
    }
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      showToast('Please fill all required (*) fields.');
      return;
    }
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        'dl_Doctor@odata.bind': `/systemusers(${form.doctorId})`,
        'dl_SubSpeciality@odata.bind': `/dl_subspecialities(${form.specialtyId})`,
        'dl_Services@odata.bind': `/dl_dlserviceses(${form.serviceId})`,
        'dl_PatientKSA@odata.bind': `/opd_ksapatientses(${form.patientId})`,
        dl_requestdatetime: fromLocalInput(form.requestAt) ?? new Date().toISOString(),
        dl_deliverydate: fromLocalInput(form.delivery),
        dl_priority: parseInt(form.priority, 10) || 1,
        dl_clinicaldescription: form.details,
        dl_tooth21: teethToChoiceValues(teeth),
      };
      if (!Number.isNaN(parseInt(form.status, 10))) payload.dl_status = parseInt(form.status, 10);
      if (!Number.isNaN(parseInt(form.shade, 10))) payload.dl_shade = parseInt(form.shade, 10);

      if (editingId) {
        await Dl_caserequestsService.update(editingId, payload as unknown as CaseWrite);
        showToast('Case Request updated successfully.');
      } else {
        await Dl_caserequestsService.create(payload as unknown as CaseWrite);
        showToast('Case Request created successfully.');
      }
      setModalOpen(false);
      await loadCases();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Error submitting request');
    } finally {
      setSubmitting(false);
    }
  }

  function openRemake(c: Dl_caserequests) {
    setRemakeFor(c);
    setRemakeForm({
      requestAt: nowLocalInput(),
      deliveryDate: '',
      category: '',
      reasonId: '',
      shadeMod: '',
      newShade: '',
      notes: '',
    });
    setRemakeOpen(true);
  }

  async function submitRemake() {
    if (!remakeFor || remakeSubmittingRef.current) return;
    if (remakeFor.dl_remakeflag === REMAKE_FLAG.Yes) {
      showToast('This case already has a remake request awaiting advisor approval.');
      return;
    }
    if (!remakeForm.category || !remakeForm.reasonId) {
      showToast('Please select remake category and reason.');
      return;
    }
    if (!remakeForm.deliveryDate) {
      showToast('Please set a Remake Delivery Date.');
      return;
    }
    if (
      remakeForm.requestAt &&
      remakeForm.deliveryDate &&
      new Date(remakeForm.deliveryDate) < new Date(remakeForm.requestAt)
    ) {
      showToast('The remake delivery date cannot be before the remake request date.');
      return;
    }
    remakeSubmittingRef.current = true;
    setRemakeSubmitting(true);
    try {
      // Just flag the EXISTING case for remake — no replacement case yet.
      // dl_remakeflag = Yes is what fires the "DL-RemakeApproval" Dataverse
      // flow, which creates the advisor-approval row for this case. The
      // replacement case (and the production steps that come with it) is
      // only created once an advisor actually approves the request — see
      // RemakeApprovals.tsx's submit(). Until then dl_status is left alone,
      // so nothing jumps into production ahead of that decision.
      const payload: Record<string, unknown> = {
        dl_remakeflag: REMAKE_FLAG.Yes,
        dl_remakenotes: remakeForm.notes.trim(),
        dl_remakedeliverydate: fromLocalInput(remakeForm.deliveryDate),
        'dl_RemakeReason@odata.bind': `/dl_remakereasons(${remakeForm.reasonId})`,
      };
      if (remakeForm.shadeMod !== '') {
        payload.dl_shademodification = remakeForm.shadeMod === 'true';
      }
      if (remakeForm.shadeMod === 'true' && remakeForm.newShade !== '') {
        payload.dl_newshade = parseInt(remakeForm.newShade, 10);
      }

      await Dl_caserequestsService.update(remakeFor.dl_caserequestid, payload as unknown as CaseWrite);

      showToast('Remake request submitted for advisor approval.');
      setRemakeOpen(false);
      await loadCases();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Error saving remake request');
    } finally {
      remakeSubmittingRef.current = false;
      setRemakeSubmitting(false);
    }
  }

  function openReject(c: Dl_caserequests) {
    setRejectFor({ id: c.dl_caserequestid, name: c.dl_name || '' });
    setRejectReason('');
  }

  async function submitReject() {
    if (!rejectFor || !rejectReason.trim() || rejectSubmitting) return;
    setRejectSubmitting(true);
    try {
      await Dl_caserequestsService.update(rejectFor.id, {
        dl_status: CASE_STATUS.Rejected,
        dl_rejectionreason: rejectReason.trim(),
      } as unknown as CaseWrite);
      showToast('Case request status updated to Rejected.');
      setRejectFor(null);
      await loadCases();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Error rejecting case');
    } finally {
      setRejectSubmitting(false);
    }
  }

  const remakeCategories = useMemo(
    () => [...new Set(remakeReasons.map((r) => r.dl_reasoncategory).filter(Boolean))] as string[],
    [remakeReasons],
  );

  return (
    <div className="dash">
      <header className="dash-topbar">
        <h1>Active Requests</h1>
        {!viewOnly && (
          <button type="button" className="dl-btn dl-btn-primary" onClick={openCreate}>
            <i className="fa-solid fa-plus" aria-hidden="true" /> Create Case
          </button>
        )}
      </header>

      <div className="dash-content">
        <div className="dash-kpis">
          <Kpi
            label="New Requests"
            value={kpi.new}
            icon="inbox"
            tone="primary"
            active={statusFilter === 'new'}
            onClick={() => {
              setStatusFilter((f) => (f === 'new' ? 'all' : 'new'));
              setPage(0);
            }}
          />
          <Kpi
            label="Remakes"
            value={kpi.remake}
            icon="rotate-left"
            tone="warning"
            active={statusFilter === 'remake'}
            onClick={() => {
              setStatusFilter((f) => (f === 'remake' ? 'all' : 'remake'));
              setPage(0);
            }}
          />
          <Kpi
            label="Fail Remake"
            value={kpi.failRemake}
            icon="triangle-exclamation"
            tone="danger"
            active={statusFilter === 'fail-remake'}
            onClick={() => {
              setStatusFilter((f) => (f === 'fail-remake' ? 'all' : 'fail-remake'));
              setPage(0);
            }}
          />
          <Kpi
            label="Rejected"
            value={kpi.rejected}
            icon="ban"
            tone="danger"
            active={statusFilter === 'rejected'}
            onClick={() => {
              setStatusFilter((f) => (f === 'rejected' ? 'all' : 'rejected'));
              setPage(0);
            }}
          />
          <Kpi
            label="Done"
            value={kpi.done}
            icon="circle-check"
            tone="success"
            active={statusFilter === 'done'}
            onClick={() => {
              setStatusFilter((f) => (f === 'done' ? 'all' : 'done'));
              setPage(0);
            }}
          />
        </div>

        <div className="dash-grid">
          <div className="dash-grid-head">
            <div className="dash-grid-title">Recent Submissions</div>
            <div className="dash-grid-search dl-search">
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search cases"
                placeholder="Search by case ID, patient, code or phone..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
              />
            </div>
          </div>

          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th style={{ width: 34 }} aria-label="Expand" />
                  <th style={{ width: 112 }}>Case</th>
                  <th style={{ width: '23%' }}>Patient</th>
                  <th style={{ width: '20%' }}>Doctor</th>
                  <th style={{ width: '22%' }}>Service</th>
                  <th style={{ width: 126 }}>Dates</th>
                  <th style={{ width: 122 }}>Status</th>
                  <th style={{ width: 104, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && <TableSkeleton rows={8} cols={8} />}
                {!loading && error && (
                  <tr>
                    <td colSpan={8} style={{ padding: 0 }}>
                      <ErrorState message={error} onRetry={() => void loadCases()} />
                    </td>
                  </tr>
                )}
                {!loading && !error && pageRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="dash-empty-cell">
                      <div className="dl-empty">
                        <i className="fa-solid fa-inbox" aria-hidden="true" />
                        <h3>{search || statusFilter !== 'all' ? 'No matches' : 'No cases yet'}</h3>
                        <p>
                          {search || statusFilter !== 'all'
                            ? 'Try a different search or clear the status filter.'
                            : 'Create a case request to get started.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
                {pageRows.map((c) => {
                  const p = c._dl_patientksa_value
                    ? patients.get(c._dl_patientksa_value)
                    : undefined;
                  const pName = p?.opd_patientname || c.dl_patientksaname || '-';
                  const pMeta = [p?.cr18c_patientbu || p?.opd_patientcode, p?.opd_phonenumber]
                    .filter(Boolean)
                    .join(' | ');
                  const isOpen = expanded.has(c.dl_caserequestid);
                  const info = stepCache.get(c.dl_caserequestid);
                  const req = fmtDateTimeParts(c.dl_requestdatetime);
                  const del = fmtDateTimeParts(c.dl_deliverydate);
                  return (
                    <Fragment key={c.dl_caserequestid}>
                      <tr
                        className={`dash-row${isOpen ? ' open' : ''}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`View case ${c.dl_name || ''}`}
                        onClick={() => openEdit(c, true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            openEdit(c, true);
                          }
                        }}
                      >
                        <td className="dash-c-exp">
                          <button
                            type="button"
                            className={`dash-expand${isOpen ? ' open' : ''}`}
                            aria-label={isOpen ? 'Hide production steps' : 'Show production steps'}
                            aria-expanded={isOpen}
                            onClick={(e) => {
                              e.stopPropagation();
                              void toggleRow(c.dl_caserequestid);
                            }}
                          >
                            <i className="fa-solid fa-chevron-right" aria-hidden="true" />
                          </button>
                        </td>
                        <td className="dash-c-case">
                          <span className="dash-caseid">{c.dl_name || 'N/A'}</span>
                          <div className="dash-chips">
                            {shadeLabel(c.dl_shade) && <span>Shade: {shadeLabel(c.dl_shade)}</span>}
                            {c.dl_priority != null && (
                              <span>
                                {c.dl_priority === 3
                                  ? 'Top Priority'
                                  : c.dl_priority === 2
                                    ? 'Urgent'
                                    : 'Normal'}
                              </span>
                            )}
                          </div>
                          {c.dl_status === CASE_STATUS.Remake && remakeReasonOf(c) && (
                            <span
                              className="dash-remake-reason"
                              title={remakeReasonOf(c)}
                            >
                              <i
                                className="fa-solid fa-triangle-exclamation"
                                aria-hidden="true"
                              />
                              <span>{remakeReasonOf(c)}</span>
                            </span>
                          )}
                        </td>
                        <td data-label="Patient">
                          <div className="dash-pt">
                            <span className="dash-pt-name">{pName}</span>
                            {pMeta && <span className="dash-pt-meta-row">{pMeta}</span>}
                          </div>
                        </td>
                        <td data-label="Doctor">
                          {refs ? userName(refs, c._dl_doctor_value) : '-'}
                        </td>
                        <td data-label="Service">
                          {refs ? serviceName(refs, c._dl_services_value) : '-'}
                          {teethLabel(c.dl_tooth21) !== 'N/A' && (
                            <div className="dash-submeta">Teeth: {teethLabel(c.dl_tooth21)}</div>
                          )}
                        </td>
                        <td className="dash-dt dash-dates" data-label="Dates">
                          <div>
                            <span className="dash-dates-k">Req</span> <b>{req.date}</b>
                          </div>
                          <div>
                            <span className="dash-dates-k">Due</span> <b>{del.date}</b>
                          </div>
                        </td>
                        <td className="dash-c-status">
                          <span className={`dl-badge ${badgeClass(c)}`}>
                            {c.dl_status != null
                              ? (Dl_caserequestsdl_status[c.dl_status] ?? 'New')
                              : 'New'}
                          </span>
                        </td>
                        <td className="dash-c-act" style={{ textAlign: 'right' }}>
                          {!viewOnly && (
                            <button
                              type="button"
                              className="dash-remake-btn"
                              disabled={!!remakeBlockedReason(c)}
                              title={remakeBlockedReason(c)}
                              onClick={(e) => {
                                e.stopPropagation();
                                openRemake(c);
                              }}
                            >
                              <i className="fa-solid fa-rotate-left" aria-hidden="true" /> Remake
                            </button>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={8} className="dash-sub">
                            {info?.decision && (
                              <div className="dash-sub-box">
                                <div className="dash-sub-title">
                                  <i className="fa-solid fa-scale-balanced" aria-hidden="true" />{' '}
                                  Advisor Remake Decision
                                </div>
                                <div className="dash-decision-table-wrap">
                                  <table className="dash-decision-table">
                                    <thead>
                                      <tr>
                                        <th>Decision</th>
                                        <th>Date</th>
                                        <th>Justification</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      <tr>
                                        <td>
                                          <span
                                            className={`dl-badge ${
                                              info.decision.text === 'Approved'
                                                ? 'dl-badge-success'
                                                : info.decision.text === 'Rejected'
                                                  ? 'dl-badge-rejected'
                                                  : 'dl-badge-muted'
                                            }`}
                                          >
                                            {info.decision.text}
                                          </span>
                                        </td>
                                        <td>{fmtDateTime(info.decision.at)}</td>
                                        <td>{info.decision.justification || '—'}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}
                            {(c.dl_remakeflag === REMAKE_FLAG.Yes ||
                              c.dl_status === CASE_STATUS.Remake) && (
                              <div className="dash-sub-box dash-sub-remake">
                                <div className="dash-sub-title">
                                  <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />{' '}
                                  Remake Request Details
                                </div>
                                <dl className="dash-facts">
                                  <div className="dash-fact dash-fact-wide">
                                    <dt>Reason</dt>
                                    <dd>{c.dl_remakereasontext || '-'}</dd>
                                  </div>
                                  <div className="dash-fact dash-fact-wide">
                                    <dt>Notes</dt>
                                    <dd>{c.dl_remakenotes || 'No notes provided.'}</dd>
                                  </div>
                                </dl>
                              </div>
                            )}
                            <div className="dash-sub-workflow">
                              <b>Live Production Workflow</b>
                              <div className="dash-sub-actions">
                                {!viewOnly && (
                                  <button
                                    type="button"
                                    className="dl-btn dl-btn-ghost sm"
                                    onClick={() => openEdit(c)}
                                  >
                                    <i className="fa-solid fa-pen" aria-hidden="true" /> Edit details
                                  </button>
                                )}
                                {!viewOnly && (
                                  <button
                                    type="button"
                                    className="dl-btn sm dash-btn-remake"
                                    disabled={!!remakeBlockedReason(c)}
                                    title={remakeBlockedReason(c)}
                                    onClick={() => openRemake(c)}
                                  >
                                    <i className="fa-solid fa-rotate-left" aria-hidden="true" /> Remake
                                  </button>
                                )}
                                {!viewOnly && (
                                  <button
                                    type="button"
                                    className="dl-btn dl-btn-danger sm"
                                    onClick={() => openReject(c)}
                                  >
                                    Reject
                                  </button>
                                )}
                              </div>
                            </div>
                            <table className="dash-steps">
                              <thead>
                                <tr>
                                  <th>Production Step</th>
                                  <th style={{ width: 150 }}>Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {info?.loading && (
                                  <tr>
                                    <td colSpan={2} className="dash-msg">
                                      Loading production steps…
                                    </td>
                                  </tr>
                                )}
                                {info && !info.loading && info.steps.length === 0 && (
                                  <tr>
                                    <td colSpan={2} className="dash-msg">
                                      No production steps found.
                                    </td>
                                  </tr>
                                )}
                                {info?.steps.map((s) => (
                                  <tr key={s.dl_casestepid}>
                                    <td>
                                      {refs ? stepName(refs, s._dl_step_value, s.dl_name) : s.dl_name}
                                    </td>
                                    <td>
                                      <span className="dl-badge dl-badge-muted">
                                        {stepStatusLabel(s.dl_stepstatus)}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pager
            page={pageSafe}
            pageCount={totalPages}
            total={filtered.length}
            pageSize={PAGE_SIZE}
            onPage={setPage}
          />
        </div>
      </div>

      {modalOpen && (
        <div className="dl-modal-overlay" onClick={() => setModalOpen(false)}>
          <div
            className="dl-modal wide"
            role="dialog"
            aria-modal="true"
            aria-label={
              modalReadOnly
                ? 'View laboratory request'
                : editingId
                  ? 'Edit laboratory request'
                  : 'Create laboratory request'
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dl-modal-header">
              <h2>
                {modalReadOnly
                  ? 'Laboratory Request Details'
                  : editingId
                    ? 'Edit Laboratory Request'
                    : 'Create Laboratory Request'}
              </h2>
              <button
                type="button"
                className="dl-modal-close"
                aria-label="Close"
                onClick={() => setModalOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="dl-modal-body dash-create-body">
              <div className="dash-create-form">
              <div className="dl-form-section">
                <span className="dl-form-section-ico">
                  <i className="fa-solid fa-user" />
                </span>
                Patient &amp; Service
              </div>
              <div className="dl-grid-4">
                <div className="dl-field-group dash-pt-search">
                  <label className="dl-label">
                    Patient <span className="dl-req">*</span>
                  </label>
                  {editingId ? (
                    (() => {
                      const p = form.patientId ? patients.get(form.patientId) : undefined;
                      return (
                        <div className="dash-pt-card">
                          <span className="dash-pt-card-avatar">
                            <i className="fa-solid fa-user" aria-hidden="true" />
                          </span>
                          <span className="dash-pt-card-info">
                            <span className="dash-pt-name">
                              {form.patientName || p?.opd_patientname || 'Unknown Patient'}
                            </span>
                            <span className="dash-pt-meta">
                              Code: {p?.cr18c_patientbu || p?.opd_patientcode || 'N/A'} · Phone:{' '}
                              {p?.opd_phonenumber || 'N/A'}
                            </span>
                          </span>
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      <div className="dl-input-wrap">
                        <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
                        <input
                          className="dl-input"
                          placeholder="Search by name, code or phone..."
                          value={ptQuery}
                          onChange={(e) => {
                            setPtQuery(e.target.value);
                            setPtSelected(false);
                          }}
                        />
                      </div>
                      {ptResults.length > 0 && (
                        <div className="dash-pt-results">
                          {ptResults.map((p) => (
                            <button
                              key={p.opd_ksapatientsid}
                              className="dash-pt-item"
                              onClick={() => {
                                setForm((f) => ({
                                  ...f,
                                  patientId: p.opd_ksapatientsid,
                                  patientName: p.opd_patientname ?? '',
                                }));
                                setPtQuery(p.opd_patientname ?? '');
                                setPtSelected(true);
                                setPtResults([]);
                                setFormErrors((fe) => ({ ...fe, patientId: '' }));
                              }}
                            >
                              <span className="dash-pt-name">{p.opd_patientname || 'Unknown'}</span>
                              <span className="dash-pt-meta">
                                Code: {p.cr18c_patientbu || p.opd_patientcode || 'N/A'} · Phone:{' '}
                                {p.opd_phonenumber || 'N/A'}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  {formErrors.patientId && (
                    <span className="dl-field-error">{formErrors.patientId}</span>
                  )}
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">
                    Doctor <span className="dl-req">*</span>
                  </label>
                  <Select
                    value={form.doctorId}
                    disabled={modalReadOnly}
                    onChange={(v) => {
                      setForm((f) => ({ ...f, doctorId: v }));
                      setFormErrors((fe) => ({ ...fe, doctorId: '' }));
                    }}
                    options={[
                      { value: '', label: '-- Select --' },
                      ...(currentDoctor && !doctors.some((d) => d.systemuserid === currentDoctor.id)
                        ? [{ value: currentDoctor.id, label: `${currentDoctor.name} (You)` }]
                        : []),
                      ...doctors.map((d) => ({
                        value: d.systemuserid,
                        label: `${d.fullname}${d.systemuserid === currentDoctor?.id ? ' (You)' : ''}`,
                      })),
                    ]}
                  />
                  {formErrors.doctorId && (
                    <span className="dl-field-error">{formErrors.doctorId}</span>
                  )}
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">
                    Sub-Speciality <span className="dl-req">*</span>
                  </label>
                  <Select
                    value={form.specialtyId}
                    disabled={modalReadOnly}
                    onChange={(v) => {
                      setForm((f) => ({ ...f, specialtyId: v, serviceId: '' }));
                      setFormErrors((fe) => ({ ...fe, specialtyId: '' }));
                    }}
                    options={[
                      { value: '', label: '-- Select --' },
                      ...subspecs.map((s) => ({
                        value: s.dl_subspecialityid,
                        label: s.dl_name || '',
                      })),
                    ]}
                  />
                  {formErrors.specialtyId && (
                    <span className="dl-field-error">{formErrors.specialtyId}</span>
                  )}
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">
                    Service <span className="dl-req">*</span>
                  </label>
                  <Select
                    value={form.serviceId}
                    disabled={modalReadOnly}
                    onChange={(v) => {
                      setForm((f) => ({ ...f, serviceId: v }));
                      setFormErrors((fe) => ({ ...fe, serviceId: '' }));
                    }}
                    options={[
                      { value: '', label: '-- Select --' },
                      ...services.map((s) => ({
                        value: s.dl_dlservicesid,
                        label: s.dl_name || '',
                      })),
                    ]}
                  />
                  {formErrors.serviceId && (
                    <span className="dl-field-error">{formErrors.serviceId}</span>
                  )}
                </div>
              </div>

              <div className="dl-form-section">
                <span className="dl-form-section-ico">
                  <i className="fa-solid fa-clipboard-list" />
                </span>
                Order Details
              </div>
              <div className="dl-grid-4">
                <div className="dl-field-group">
                  <label className="dl-label">Priority</label>
                  <Select
                    value={form.priority}
                    disabled={modalReadOnly}
                    onChange={(v) => setForm((f) => ({ ...f, priority: v }))}
                    options={[
                      { value: '1', label: '1 (Normal)' },
                      { value: '2', label: '2 (Urgent)' },
                      { value: '3', label: '3 (Top Priority)' },
                    ]}
                  />
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">Status</label>
                  <Select
                    value={form.status}
                    disabled={!editingId || modalReadOnly}
                    onChange={(v) => setForm((f) => ({ ...f, status: v }))}
                    options={[
                      { value: String(CASE_STATUS.New), label: 'New' },
                      { value: String(CASE_STATUS.Remake), label: 'Remake' },
                      { value: String(CASE_STATUS.FailRemake), label: 'Fail Remake' },
                      { value: String(CASE_STATUS.Rejected), label: 'Rejected' },
                      { value: String(CASE_STATUS.Done), label: 'Done' },
                    ]}
                  />
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">Shade</label>
                  <Select
                    value={form.shade}
                    disabled={modalReadOnly}
                    onChange={(v) => setForm((f) => ({ ...f, shade: v }))}
                    options={SHADES.map((s) => ({ value: String(s.value), label: s.label }))}
                  />
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">Request Date</label>
                  <DateTimeInput value={form.requestAt} onChange={() => {}} disabled />
                </div>
              </div>

              <div className="dl-grid-2">
                <div className="dl-field-group">
                  <label className="dl-label">
                    Delivery Date <span className="dl-req">*</span>
                  </label>
                  <DateTimeInput
                    value={form.delivery}
                    min={form.requestAt || undefined}
                    onChange={(v) => {
                      setForm((f) => ({ ...f, delivery: v }));
                      setFormErrors((fe) => ({ ...fe, delivery: '' }));
                    }}
                    disabled={modalReadOnly}
                  />
                  {formErrors.delivery && (
                    <span className="dl-field-error">{formErrors.delivery}</span>
                  )}
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">Clinical Description</label>
                  <textarea
                    className="dl-textarea"
                    value={form.details}
                    onChange={(e) => setForm((f) => ({ ...f, details: e.target.value }))}
                    disabled={modalReadOnly}
                    placeholder="Specific instructions..."
                  />
                </div>
              </div>

              {remakeInfo && (
                <div className="dash-remake-panel">
                  <div className="dl-field-group">
                    <label className="dl-label">Remake Reason</label>
                    <input className="dl-input" value={remakeInfo.reason} disabled />
                  </div>
                  <div className="dl-field-group">
                    <label className="dl-label">Remake Notes</label>
                    <textarea className="dl-textarea" value={remakeInfo.notes} disabled />
                  </div>
                </div>
              )}

              </div>

              <div className="dash-create-tooth">
                <div className="dl-form-section">
                  <span className="dl-form-section-ico">
                    <i className="fa-solid fa-tooth" />
                  </span>
                  Tooth Selection
                </div>
                <div className="dash-tooth-chart">
                  <div className="dash-tooth-title">
                    <span>
                      <i className="fa-solid fa-tooth" aria-hidden="true" />{' '}
                      {modalReadOnly ? 'Selected teeth' : 'Click a tooth to select'}
                    </span>
                    <span className="dash-tooth-viewtoggle" role="group" aria-label="Chart view">
                      <button
                        type="button"
                        className={!tooth3D ? 'active' : ''}
                        onClick={() => setTooth3D(false)}
                      >
                        2D
                      </button>
                      <button
                        type="button"
                        className={tooth3D ? 'active' : ''}
                        onClick={() => setTooth3D(true)}
                      >
                        3D
                      </button>
                    </span>
                  </div>
                  <div
                    className="dash-tooth-canvas"
                    style={modalReadOnly ? { pointerEvents: 'none' } : undefined}
                  >
                    {tooth3D ? (
                      <Suspense
                        fallback={<div className="tc3d-loading">Loading 3D model…</div>}
                      >
                        <ToothChart3DLazy
                          selected={teeth}
                          onToggle={(t) => {
                            if (modalReadOnly) return;
                            setTeeth((prev) => {
                              const n = new Set(prev);
                              if (n.has(t)) n.delete(t);
                              else n.add(t);
                              return n;
                            });
                          }}
                        />
                      </Suspense>
                    ) : (
                      <ToothChart2D
                        selected={teeth}
                        onToggle={(t) => {
                          if (modalReadOnly) return;
                          setTeeth((prev) => {
                            const n = new Set(prev);
                            if (n.has(t)) n.delete(t);
                            else n.add(t);
                            return n;
                          });
                        }}
                      />
                    )}
                  </div>
                </div>
                <div className="dash-tooth-summary">
                  <div className="dash-tooth-summary-head">
                    <span className="dash-tooth-summary-title">
                      <i className="fa-solid fa-tooth" aria-hidden="true" />
                      Selected Teeth
                      <span className="dash-count">{teeth.size}</span>
                    </span>
                    {teeth.size > 0 && !modalReadOnly && (
                      <button
                        type="button"
                        className="dash-tooth-clear"
                        onClick={() => setTeeth(new Set())}
                      >
                        <i className="fa-solid fa-eraser" aria-hidden="true" /> Clear all
                      </button>
                    )}
                  </div>
                  <div className="dash-tooth-chips">
                    {teeth.size === 0 ? (
                      <div className="dash-tooth-empty">
                        <i className="fa-solid fa-hand-pointer" aria-hidden="true" />
                        <span>Click a tooth on the model to add it here</span>
                      </div>
                    ) : (
                      [...teeth]
                        .sort((a, b) => Number(a) - Number(b))
                        .map((t) => (
                          <span key={t} className="dash-tooth-chip">
                            <span className="dash-tooth-chip-num">{t}</span>
                            {!modalReadOnly && (
                              <button
                                type="button"
                                className="dash-tooth-chip-x"
                                title={`Remove tooth ${t}`}
                                aria-label={`Remove tooth ${t}`}
                                onClick={() =>
                                  setTeeth((prev) => {
                                    const n = new Set(prev);
                                    n.delete(t);
                                    return n;
                                  })
                                }
                              >
                                <i className="fa-solid fa-xmark" aria-hidden="true" />
                              </button>
                            )}
                          </span>
                        ))
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="dl-modal-footer">
              {modalReadOnly ? (
                <>
                  {!viewOnly && (
                    <button
                      type="button"
                      className="dl-btn dl-btn-primary"
                      onClick={() => setModalReadOnly(false)}
                    >
                      <i className="fa-solid fa-pen" aria-hidden="true" /> Edit
                    </button>
                  )}
                  <button className="dl-btn dl-btn-ghost" onClick={() => setModalOpen(false)}>
                    Close
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="dl-btn dl-btn-primary"
                    onClick={submitCase}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <span className="dl-spinner" />
                    ) : editingId ? (
                      'Save Changes'
                    ) : (
                      'Submit Request'
                    )}
                  </button>
                  <button className="dl-btn dl-btn-ghost" onClick={() => setModalOpen(false)}>
                    Cancel
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {remakeOpen && (
        <div className="dl-modal-overlay" onClick={() => setRemakeOpen(false)}>
          <div
            className="dl-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Submit remake request"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dl-modal-header">
              <h2>Submit Remake Request</h2>
              <button
                type="button"
                className="dl-modal-close"
                aria-label="Close"
                onClick={() => setRemakeOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="dl-modal-body">
              <div className="dl-grid-2">
                <div className="dl-field-group">
                  <label className="dl-label">Case</label>
                  <input className="dl-input" value={remakeFor?.dl_name ?? ''} disabled />
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">Remake Request At</label>
                  <DateTimeInput
                    value={remakeForm.requestAt}
                    onChange={(v) => setRemakeForm((f) => ({ ...f, requestAt: v }))}
                  />
                </div>
              </div>
              <div className="dl-grid-2">
                <div className="dl-field-group">
                  <label className="dl-label">
                    Remake Delivery Date <span className="dl-req">*</span>
                  </label>
                  <DateTimeInput
                    value={remakeForm.deliveryDate}
                    min={remakeForm.requestAt || undefined}
                    onChange={(v) => setRemakeForm((f) => ({ ...f, deliveryDate: v }))}
                  />
                </div>
                <div className="dl-field-group">
                  <label className="dl-label">
                    Reason Category <span className="dl-req">*</span>
                  </label>
                  <Select
                    value={remakeForm.category}
                    onChange={(v) => setRemakeForm((f) => ({ ...f, category: v, reasonId: '' }))}
                    options={[
                      { value: '', label: '-- Select Category --' },
                      ...remakeCategories.map((c) => ({ value: c, label: c })),
                    ]}
                  />
                </div>
              </div>
              <div className="dl-field-group">
                <label className="dl-label">
                  Reason <span className="dl-req">*</span>
                </label>
                <Select
                  value={remakeForm.reasonId}
                  disabled={!remakeForm.category}
                  onChange={(v) => setRemakeForm((f) => ({ ...f, reasonId: v }))}
                  options={[
                    { value: '', label: '-- Select Reason --' },
                    ...remakeReasons
                      .filter((r) => r.dl_reasoncategory === remakeForm.category)
                      .map((r) => ({ value: r.dl_remakereasonid, label: r.dl_reason || '' })),
                  ]}
                />
              </div>
              <div className="dl-grid-2">
                <div className="dl-field-group">
                  <label className="dl-label">Shade Modification?</label>
                  <Select
                    value={remakeForm.shadeMod}
                    onChange={(v) => setRemakeForm((f) => ({ ...f, shadeMod: v, newShade: '' }))}
                    options={[
                      { value: '', label: '-- Select --' },
                      { value: 'true', label: 'Yes' },
                      { value: 'false', label: 'No' },
                    ]}
                  />
                </div>
                {remakeForm.shadeMod === 'true' && (
                  <div className="dl-field-group">
                    <label className="dl-label">New Shade</label>
                    <Select
                      value={remakeForm.newShade}
                      onChange={(v) => setRemakeForm((f) => ({ ...f, newShade: v }))}
                      options={[
                        { value: '', label: '-- Select Shade --' },
                        ...SHADES.map((s) => ({ value: String(s.value), label: s.label })),
                      ]}
                    />
                  </div>
                )}
              </div>
              <div className="dl-field-group">
                <label className="dl-label">Notes</label>
                <textarea
                  className="dl-textarea"
                  value={remakeForm.notes}
                  onChange={(e) => setRemakeForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Optional notes..."
                />
              </div>
            </div>
            <div className="dl-modal-footer">
              <button
                className="dl-btn dl-btn-danger"
                onClick={submitRemake}
                disabled={remakeSubmitting}
              >
                {remakeSubmitting ? <span className="dl-spinner" /> : 'Submit Remake'}
              </button>
              <button
                className="dl-btn dl-btn-ghost"
                onClick={() => setRemakeOpen(false)}
                disabled={remakeSubmitting}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {rejectFor && (
        <div className="dl-modal-overlay" onClick={() => setRejectFor(null)}>
          <div
            className="dl-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Reject case"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dl-modal-header">
              <h2>Reject case</h2>
              <button
                type="button"
                className="dl-modal-close"
                aria-label="Close"
                onClick={() => setRejectFor(null)}
              >
                ×
              </button>
            </div>
            <div className="dl-modal-body">
              <p className="dash-reject-sub">
                Reject <strong>Case {rejectFor.name || 'this case'}</strong>? This sets its status to
                Rejected.
              </p>
              <div className="dl-field-group">
                <label className="dl-label">Rejection reason *</label>
                <textarea
                  className="dl-textarea"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Why is this case being rejected?"
                />
              </div>
            </div>
            <div className="dl-modal-footer">
              <button
                type="button"
                className="dl-btn dl-btn-danger"
                onClick={submitReject}
                disabled={rejectSubmitting || !rejectReason.trim()}
              >
                {rejectSubmitting ? (
                  <span className="dl-spinner" />
                ) : (
                  <>
                    <i className="fa-solid fa-ban" aria-hidden="true" /> Confirm Reject
                  </>
                )}
              </button>
              <button
                type="button"
                className="dl-btn dl-btn-ghost"
                onClick={() => setRejectFor(null)}
                disabled={rejectSubmitting}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {toastNode}
    </div>
  );
}

function Kpi({
  label,
  value,
  icon,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: number;
  icon: string;
  tone: 'primary' | 'warning' | 'danger' | 'success';
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`dash-kpi dash-kpi-${tone}${active ? ' active' : ''}`}
      onClick={onClick}
    >
      <span className="dash-kpi-icon">
        <i className={`fa-solid fa-${icon}`} aria-hidden="true" />
      </span>
      <span className="dash-kpi-body">
        <span className="dash-kpi-label">{label}</span>
        <span className="dash-kpi-value">{value}</span>
      </span>
    </button>
  );
}
