import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './ProductionHub.css';
import { Dl_casestepsService, Dl_caserequestsService, Dl_techniciansService } from '../lib/crossOrgServices';
import type { Dl_casesteps } from '../generated/models/Dl_casestepsModel';
import type { Systemusers } from '../generated/models/SystemusersModel';
import { Dl_caserequestsdl_status, Dl_caserequestsdl_shade } from '../generated/models/Dl_caserequestsModel';
import {
  rows,
  fmtDate,
  toLocalInput,
  fromLocalInput,
  STEP_STATUS,
  CASE_STATUS,
  MAX_PAGE,
  REMAKE_FLAG,
} from '../lib/dv';
import {
  loadRefs,
  clearRefsCache,
  patientName,
  userName,
  serviceName,
  specialityName,
  technicianName,
  delayReasonName,
  caseName,
  caseRecord,
  patientCode,
  teethLabel,
  stepName,
  stepSeq,
  cleanStepName,
  type Refs,
} from '../lib/refs';
import { ListSkeleton, ErrorState, Pager, DateTimeInput, Select } from '../lib/ui';
import { useOnEscape } from '../lib/hooks';
import { useToast } from '../lib/toast';

type StepUpdate = Parameters<typeof Dl_casestepsService.update>[1];
type CaseUpdate = Parameters<typeof Dl_caserequestsService.update>[1];

interface StepDraft {
  tech: string;
  status: number;
  start: string;
  finish: string;
  just: string;
}

interface Step {
  id: string;
  name: string;
  seq: number;
  status: string;
  statusCode?: number;
  techId?: string;
  techName?: string;
  start: string;
  finish: string;
  delay?: boolean;
  tatFlag: boolean;
  justification: string;
  delayReason: string;
}
interface CaseGroup {
  id: string;
  name: string;
  patient: string;
  patientCode: string;
  doctor: string;
  service: string;
  subSpeciality: string;
  delivery: string;
  deliveryRaw?: string;
  status: string;
  priority: string;
  shade: string;
  requestDate: string;
  teeth: string;
  clinicalDescription: string;
  pendingRemake: boolean;
  steps: Step[];
}

const STATUS_OPTIONS = [
  { value: STEP_STATUS.NotStarted, label: 'Not Started' },
  { value: STEP_STATUS.InProgress, label: 'In Progress' },
  { value: STEP_STATUS.Delayed, label: 'Delayed' },
  { value: STEP_STATUS.Done, label: 'Done' },
];

function statusColor(s: string): string {
  if (s.includes('Done') || s.includes('Completed')) return 'var(--success)';
  if (s.includes('Progress')) return 'var(--warning)';
  if (s.includes('Delayed') || s.includes('Benchmark')) return 'var(--danger)';
  return 'var(--text-muted)';
}

function stepStatusLabel(code: number | undefined): string {
  if (code == null) return 'Not Started';
  return (
    { 121840000: 'Not Started', 121840001: 'In Progress', 121840002: 'Delayed', 121840003: 'Done' }[
      code
    ] ?? 'Not Started'
  );
}

function buildGroups(steps: Dl_casesteps[], refs: Refs): CaseGroup[] {
  const groups = new Map<string, CaseGroup>();
  for (const s of steps) {
    const cid = s._dl_case_value;
    if (!cid) continue;
    const c = caseRecord(refs, cid);
    if (!groups.has(cid)) {
      groups.set(cid, {
        id: cid,
        name: caseName(refs, cid) || 'N/A',
        patient: patientName(refs, c),
        patientCode: patientCode(refs, c),
        doctor: userName(refs, c?._dl_doctor_value),
        service: serviceName(refs, c?._dl_services_value),
        subSpeciality: specialityName(refs, c?._dl_subspeciality_value),
        delivery: c?.dl_deliverydate ? fmtDate(c.dl_deliverydate) : 'N/A',
        deliveryRaw: c?.dl_deliverydate ?? undefined,
        status: c?.dl_status != null ? (Dl_caserequestsdl_status[c.dl_status] ?? 'New') : 'New',
        priority:
          c?.dl_priority === 3 ? 'Top Priority' : c?.dl_priority === 2 ? 'Urgent' : 'Normal',
        shade: c?.dl_shade != null ? (Dl_caserequestsdl_shade[c.dl_shade] ?? '') : '',
        requestDate: c?.dl_requestdatetime ? fmtDate(c.dl_requestdatetime) : 'N/A',
        teeth: teethLabel(c?.dl_tooth21),
        clinicalDescription: c?.dl_clinicaldescription || '',
        pendingRemake: c?.dl_remakeflag === REMAKE_FLAG.Yes,
        steps: [],
      });
    }
    groups.get(cid)!.steps.push({
      id: s.dl_casestepid,
      name: stepName(refs, s._dl_step_value, s.dl_name),
      seq: stepSeq(refs, s._dl_step_value),
      status: stepStatusLabel(s.dl_stepstatus),
      statusCode: s.dl_stepstatus,
      techId: s._dl_assignedtechnician_value ?? undefined,
      techName: technicianName(refs, s._dl_assignedtechnician_value),
      start: s.dl_startedat ? toLocalInput(s.dl_startedat) : '',
      finish: s.dl_finishedat ? toLocalInput(s.dl_finishedat) : '',
      delay: s.dl_delayflag,
      tatFlag: !!s.dl_tatflag,
      justification: s.dl_delayjustification || '',
      delayReason:
        s.dl_delayreasontext || delayReasonName(refs, s._dl_delayreason_value) || '',
    });
  }
  return [...groups.values()]
    // hide a case from production while its remake is awaiting an advisor's
    // decision — its current steps belong to the attempt that's about to be
    // superseded, so there's nothing to work on until Approve creates the
    // replacement case (with its own fresh steps) or Reject clears the flag
    .filter((g) => !g.pendingRemake)
    .filter((g) => g.status.toLowerCase() !== 'rejected')
    .map((g) => {
      g.steps.sort((a, b) => a.seq - b.seq || a.name.localeCompare(b.name));
      return g;
    });
}

export function ProductionHub() {
  const { showToast, toastNode } = useToast();
  const [cases, setCases] = useState<CaseGroup[]>([]);
  const [refs, setRefs] = useState<Refs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [sel, setSel] = useState<{ caseId: string; stepId: string } | null>(null);

  // detail form state
  const [fTech, setFTech] = useState('');
  // search-by-name picker for Assigned Technician (searches the linked Users
  // table name, not just the Technician record's own label)
  const [techQuery, setTechQuery] = useState('');
  const [techSelected, setTechSelected] = useState(false);
  const [fStatus, setFStatus] = useState<number>(STEP_STATUS.NotStarted);
  const [fStart, setFStart] = useState('');
  const [fFinish, setFFinish] = useState('');
  const [fJust, setFJust] = useState('');
  const [saving, setSaving] = useState(false);
  // unsaved edits per step, keyed by step id — lets the tech fill in several
  // steps while navigating the stepper and save them all together at the end
  // instead of losing whatever wasn't saved before moving to the next step
  const draftsRef = useRef<Map<string, StepDraft>>(new Map());
  // guards the delay-flag / clear-delay / reject writes below against a
  // double-click firing the cross-environment update twice before the first
  // one resolves (cross-org round trips are slower, widening that window)
  const [actionSaving, setActionSaving] = useState(false);

  // modals
  const [delayOpen, setDelayOpen] = useState(false);
  const [delayCat, setDelayCat] = useState('');
  const [delayReasonId, setDelayReasonId] = useState('');
  const [delayNewDue, setDelayNewDue] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectFor, setRejectFor] = useState<{ id: string; name: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [steps, r] = await Promise.all([
        rows(
          Dl_casestepsService.getAll({
            // See the matching comment in Dashboard.tsx — trims the response
            // to only the columns buildGroups()/Step actually read.
            select: [
              'dl_casestepid',
              '_dl_case_value',
              '_dl_step_value',
              'dl_name',
              'dl_stepstatus',
              '_dl_assignedtechnician_value',
              'dl_startedat',
              'dl_finishedat',
              'dl_delayflag',
              'dl_tatflag',
              'dl_delayjustification',
              'dl_delayreasontext',
              '_dl_delayreason_value',
            ],
            orderBy: ['createdon desc'],
            maxPageSize: MAX_PAGE,
          }),
        ),
        loadRefs([
          'cases',
          'patients2',
          'users',
          'services',
          'serviceSteps',
          'specialities',
          'technicians',
          'delayReasons',
        ]),
      ]);
      // See the matching comment in Dashboard.tsx — only fetch the patients
      // these cases actually reference, not the whole hospital-wide table.
      const { patients } = await loadRefs(['patients'], {
        patientIds: [...r.cases.values()].map((c) => c._dl_patientksa_value),
      });
      const fullRefs: Refs = { ...r, patients };
      setRefs(fullRefs);
      setCases(buildGroups(steps, fullRefs));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load production steps');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useOnEscape(delayOpen, () => setDelayOpen(false));
  useOnEscape(rejectOpen, () => setRejectOpen(false));
  useOnEscape(!!openCaseId && !delayOpen && !rejectOpen, () => {
    setSel(null);
    setOpenCaseId(null);
  });

  const selected = useMemo(() => {
    if (!sel) return null;
    const c = cases.find((x) => x.id === sel.caseId);
    const step = c?.steps.find((s) => s.id === sel.stepId);
    return c && step ? { c, step } : null;
  }, [cases, sel]);

  const openCase = useMemo(
    () => (openCaseId ? cases.find((c) => c.id === openCaseId) ?? null : null),
    [cases, openCaseId],
  );
  // step detail shown inline inside the case modal (not a separate popup)
  const detail = selected && openCase && selected.c.id === openCase.id ? selected : null;

  const stepIdx =
    openCase && detail ? openCase.steps.findIndex((s) => s.id === detail.step.id) : -1;
  function goStep(delta: number) {
    if (!openCase || stepIdx < 0) return;
    const next = openCase.steps[stepIdx + delta];
    if (next) setSel({ caseId: openCase.id, stepId: next.id });
  }

  // opening a case auto-selects its first step so the stepper + form show straight away
  useEffect(() => {
    if (openCase && !detail && openCase.steps.length > 0) {
      setSel({ caseId: openCase.id, stepId: openCase.steps[0].id });
    }
  }, [openCase, detail]);

  // the horizontal stepper scrolls on narrow screens — keep the current step
  // in view instead of leaving it clipped off the edge
  const hstepperRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!detail) return;
    hstepperRef.current
      ?.querySelector('.prod-hstepper-step.is-current')
      ?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [detail]);

  // `technicianName` is for read-only labels and deliberately falls back to
  // the word "Unassigned" — wrong for an editable search box, which should
  // just be blank (showing its placeholder) when nothing resolves, never
  // contain the literal word "Unassigned" as if it were typed/selected text.
  function techSearchLabel(r: Refs, id: string): string {
    const t = r.technicians.get(id);
    if (!t) return '';
    const linkedUserId = t._dl_technicianname_value;
    const linkedUserName = linkedUserId ? r.users.get(linkedUserId)?.fullname : undefined;
    return linkedUserName || t.dl_name || '';
  }

  // Loads the current step's fields — from its saved draft if one exists
  // (restoring exactly what was typed before navigating away), otherwise
  // from the step's real saved data. The technician box is set in the SAME
  // effect as fTech itself (not a separate effect reacting to fTech) so
  // there's no gap between "fTech changed" and "the box reflects it" for
  // React to batch oddly across — one state update, one consistent result.
  useEffect(() => {
    if (!selected) return;
    const draft = draftsRef.current.get(selected.step.id);
    const techId = draft ? draft.tech : (selected.step.techId ?? '');
    setFTech(techId);
    setTechQuery(techId && refs ? techSearchLabel(refs, techId) : '');
    setTechSelected(true);
    if (draft) {
      setFStatus(draft.status);
      setFStart(draft.start);
      setFFinish(draft.finish);
      setFJust(draft.just);
      return;
    }
    setFStatus(selected.step.statusCode ?? STEP_STATUS.NotStarted);
    setFStart(selected.step.start);
    setFFinish(selected.step.finish);
    setFJust(selected.step.justification);
  }, [selected, refs]);

  function updateDraft(patch: Partial<StepDraft>) {
    if (!selected) return;
    const base = draftsRef.current.get(selected.step.id) ?? {
      tech: fTech,
      status: fStatus,
      start: fStart,
      finish: fFinish,
      just: fJust,
    };
    draftsRef.current.set(selected.step.id, { ...base, ...patch });
  }

  const caseCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of cases) {
      const k = c.status.toLowerCase().replace(/\s+/g, '-');
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  }, [cases]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter((c) => {
      if (
        statusFilter !== 'all' &&
        c.status.toLowerCase().replace(/\s+/g, '-') !== statusFilter
      )
        return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.patient.toLowerCase().includes(q) ||
        c.steps.some((s) => s.name.toLowerCase().includes(q))
      );
    });
  }, [cases, search, statusFilter]);

  const RAIL_PAGE = 15;
  const [railPage, setRailPage] = useState(0);
  useEffect(() => setRailPage(0), [search, statusFilter]);
  const railPageCount = Math.max(1, Math.ceil(filteredCases.length / RAIL_PAGE));
  const railPage_ = Math.min(railPage, railPageCount - 1);
  const pagedCases = filteredCases.slice(
    railPage_ * RAIL_PAGE,
    railPage_ * RAIL_PAGE + RAIL_PAGE,
  );

  // Searches the Users table directly (not just the handful of existing
  // Technician rows) — picking a user who has no Technician record linked to
  // them yet auto-creates one, so every user is assignable, not only ones
  // someone already set up a Technician row for.
  const techResults = useMemo(() => {
    if (!refs || techSelected) return [];
    const q = techQuery.trim().toLowerCase();
    if (!q) return [];
    return [...refs.users.values()].filter(
      (u) =>
        (u.fullname || '').toLowerCase().includes(q) ||
        (u.internalemailaddress || '').toLowerCase().includes(q) ||
        (u.domainname || '').toLowerCase().includes(q),
    );
  }, [refs, techQuery, techSelected]);

  async function pickTechnicianUser(user: Systemusers) {
    if (!refs) return;
    const existing = [...refs.technicians.values()].find(
      (t) => t._dl_technicianname_value === user.systemuserid,
    );
    setTechQuery(user.fullname || '');
    setTechSelected(true);
    if (existing) {
      setFTech(existing.dl_technicianid);
      updateDraft({ tech: existing.dl_technicianid });
      return;
    }
    try {
      const payload: Record<string, unknown> = {
        dl_name: user.fullname || 'Unnamed Technician',
        'dl_TechnicianName@odata.bind': `/systemusers(${user.systemuserid})`,
      };
      const result = await Dl_techniciansService.create(payload as never);
      const newId = result.data?.dl_technicianid;
      if (result.success && newId) {
        setFTech(newId);
        updateDraft({ tech: newId });
        // reference data (including the technician list) is cached for 5
        // minutes — without clearing it here, the reload below would keep
        // serving the stale list from before this technician existed, so its
        // name could never resolve anywhere in this session
        clearRefsCache();
        await load();
      } else {
        showToast('Could not create a technician record for this user.');
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not create a technician record for this user.');
    }
  }

  const delayReasons = useMemo(
    () => (refs ? [...refs.delayReasons.values()] : []),
    [refs],
  );
  const delayCategories = useMemo(
    () => [...new Set(delayReasons.map((r) => r.dl_reasoncategory).filter(Boolean))] as string[],
    [delayReasons],
  );

  const isDelayed = !!selected && (selected.step.delay || selected.step.statusCode === STEP_STATUS.Delayed);
  const isExceeding = !!selected?.step.tatFlag;

  async function saveStep() {
    if (!selected) return;
    if (fStart && fFinish && new Date(fFinish) < new Date(fStart)) {
      showToast('Completed At cannot be before Started At.');
      return;
    }
    // make sure whatever is currently on screen is captured too, even if the
    // tech never navigated away from it after editing
    updateDraft({ tech: fTech, status: fStatus, start: fStart, finish: fFinish, just: fJust });

    setSaving(true);
    try {
      const entries = [...draftsRef.current.entries()];
      const writes: Promise<unknown>[] = entries.map(([stepId, d]) => {
        const payload: Record<string, unknown> = {
          dl_stepstatus: d.status,
          dl_startedat: fromLocalInput(d.start),
          dl_finishedat: fromLocalInput(d.finish),
          dl_delayjustification: d.just.trim(),
        };
        // Explicitly null the bind — not just omitting the field when empty —
        // so clearing a step's technician in the UI and saving actually
        // clears it in Dataverse. An omitted field in a PATCH leaves the
        // existing value untouched, which is why a step that once had a
        // technician assigned kept showing it even after "clearing" it here.
        payload['dl_AssignedTechnician@odata.bind'] = d.tech ? `/dl_technicians(${d.tech})` : null;
        return Dl_casestepsService.update(stepId, payload as StepUpdate);
      });

      const draftMap = new Map(entries);
      const allDone = selected.c.steps.every(
        (s) => (draftMap.get(s.id)?.status ?? s.statusCode) === STEP_STATUS.Done,
      );
      if (allDone) {
        writes.push(
          Dl_caserequestsService.update(selected.c.id, {
            dl_status: CASE_STATUS.Done,
          } as CaseUpdate),
        );
      } else if (selected.c.status.toLowerCase() === 'done') {
        // A previously-completed step was reopened (status changed away from
        // Done) after the case itself had already been marked Done — without
        // this, the case badge keeps showing "Done" forever even though its
        // steps are no longer all complete.
        writes.push(
          Dl_caserequestsService.update(selected.c.id, {
            dl_status: CASE_STATUS.New,
          } as CaseUpdate),
        );
      }
      await Promise.all(writes);
      draftsRef.current.clear();

      showToast(
        allDone
          ? 'All steps are Done for this case.'
          : entries.length > 1
            ? `Saved ${entries.length} steps.`
            : 'Production changes saved successfully',
      );
      setOpenCaseId(null);
      setSel(null);
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  function openDelayModal() {
    if (!selected) return;
    setDelayCat('');
    setDelayReasonId('');
    setDelayNewDue(selected.c.deliveryRaw ? toLocalInput(selected.c.deliveryRaw) : '');
    setDelayOpen(true);
  }

  async function applyDelay() {
    if (!selected || !delayReasonId || actionSaving) return;
    setActionSaving(true);
    try {
      // the step flag and the case's due date are different records with no
      // dependency between them — fire both cross-environment writes together
      const writes: Promise<unknown>[] = [
        Dl_casestepsService.update(selected.step.id, {
          dl_delayflag: true,
          dl_stepstatus: STEP_STATUS.Delayed,
          'dl_DelayReason@odata.bind': `/dl_delayreasons(${delayReasonId})`,
        }),
      ];
      if (delayNewDue) {
        writes.push(
          Dl_caserequestsService.update(selected.c.id, {
            dl_deliverydate: fromLocalInput(delayNewDue),
          } as CaseUpdate),
        );
      }
      await Promise.all(writes);
      setDelayOpen(false);
      showToast(delayNewDue ? 'Delay flag applied and due date updated.' : 'Delay flag applied.');
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not apply delay');
    } finally {
      setActionSaving(false);
    }
  }

  async function clearDelay() {
    if (!selected || actionSaving) return;
    setActionSaving(true);
    try {
      await Dl_casestepsService.update(selected.step.id, {
        dl_delayflag: false,
        dl_stepstatus: STEP_STATUS.InProgress,
      });
      showToast('Delay cleared. Step is back in production.');
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not clear delay');
    } finally {
      setActionSaving(false);
    }
  }

  function openReject(id: string, name: string) {
    setRejectFor({ id, name });
    setRejectReason('');
    setRejectOpen(true);
  }

  async function submitReject() {
    if (!rejectFor || !rejectReason.trim() || actionSaving) return;
    setActionSaving(true);
    try {
      await Dl_caserequestsService.update(rejectFor.id, {
        dl_status: CASE_STATUS.Rejected,
        dl_rejectionreason: rejectReason.trim(),
      } as CaseUpdate);
      setRejectOpen(false);
      showToast('Case rejected and reason saved.');
      setSel(null);
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not reject case');
    } finally {
      setActionSaving(false);
    }
  }

  return (
    <div className="prod">
      <header className="prod-topbar">
        <div className="dl-brand">
          <div className="dl-brand-icon">
            <i className="fa-solid fa-tooth" />
          </div>
          <div className="dl-brand-name">Production Hub</div>
        </div>
      </header>

      <div className="prod-board">
        <div className="prod-list-head">
          <span className="prod-list-title">
            <i className="fa-solid fa-folder-open" aria-hidden="true" /> Active cases
          </span>
        </div>

        <div className="prod-filters-row">
          <div className="prod-search dl-search">
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search cases or production steps"
              placeholder="Search cases or production steps..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!loading && !error && cases.length > 0 && (
            <div className="prod-filters" role="group" aria-label="Filter by status">
              <button
                type="button"
                className={`prod-filter${statusFilter === 'all' ? ' active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                All <span className="prod-filter-n">{cases.length}</span>
              </button>
              {[
                { key: 'new', label: 'New' },
                { key: 'remake', label: 'Remake' },
                { key: 'fail-remake', label: 'Fail Remake' },
                { key: 'done', label: 'Done' },
              ]
                .filter((f) => caseCounts[f.key])
                .map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className={`prod-filter is-${f.key}${statusFilter === f.key ? ' active' : ''}`}
                    onClick={() => setStatusFilter(f.key)}
                  >
                    {f.label} <span className="prod-filter-n">{caseCounts[f.key]}</span>
                  </button>
                ))}
            </div>
          )}
        </div>

        {loading && <ListSkeleton rows={8} />}
        {!loading && error && <ErrorState message={error} onRetry={() => void load()} />}
        {!loading && !error && filteredCases.length === 0 && (
          <div className="prod-list-empty">
            {search || statusFilter !== 'all' ? 'No cases match your filter.' : 'No active cases.'}
          </div>
        )}

        {!loading && !error && filteredCases.length > 0 && (
          <div className="prod-grid">
            {pagedCases.map((c) => {
              const done = c.steps.filter((s) => s.statusCode === STEP_STATUS.Done).length;
              const total = c.steps.length;
              const pct = total ? Math.round((done / total) * 100) : 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={openCaseId === c.id}
                  className={`prod-card prod-status-${c.status
                    .toLowerCase()
                    .replace(/\s+/g, '-')}${openCaseId === c.id ? ' active' : ''}`}
                  onClick={() => setOpenCaseId(openCaseId === c.id ? null : c.id)}
                >
                  <span className="prod-card-top">
                    <span className="prod-card-title">
                      <span className="prod-card-tag" aria-hidden="true" />
                      <span className="prod-card-case">{c.patient || 'Unknown Patient'}</span>
                      {c.patientCode && <span className="prod-card-code">{c.patientCode}</span>}
                    </span>
                    <span
                      className={`dl-badge prod-card-badge prod-status-${c.status
                        .toLowerCase()
                        .replace(/\s+/g, '-')}`}
                    >
                      {c.status}
                    </span>
                  </span>
                  <span className="prod-card-sub">
                    <span className="prod-card-sub-ico">
                      <i className="fa-solid fa-file-signature" aria-hidden="true" />
                    </span>
                    <span className="prod-card-sub-text">
                      Case {c.name}
                      {c.service && c.service !== 'N/A' ? ` · ${c.service}` : ''}
                      {c.shade ? ` · Shade ${c.shade}` : ''}
                    </span>
                  </span>
                  <span className="prod-card-prog">
                    <span className="prod-card-prog-bar">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                    <span className="prod-card-prog-txt">
                      {done}/{total}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {!loading && !error && (
          <Pager
            page={railPage_}
            pageCount={railPageCount}
            total={filteredCases.length}
            pageSize={RAIL_PAGE}
            onPage={setRailPage}
          />
        )}

      </div>

      {openCase && (
        <div
          className="dl-modal-overlay"
          onClick={() => {
            draftsRef.current.clear();
            setSel(null);
            setOpenCaseId(null);
          }}
        >
          <div
            className="dl-modal wide prod-steps-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Case ${openCase.name} production steps`}
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const doneN = openCase.steps.filter(
                (s) => s.statusCode === STEP_STATUS.Done,
              ).length;
              const totalN = openCase.steps.length;
              return (
                <header className="prod-work-topbar">
                  <span className="prod-work-case">
                    <i className="fa-solid fa-folder" aria-hidden="true" /> Case {openCase.name}
                  </span>
                  <span className="prod-work-progress">
                    {doneN}/{totalN} steps
                  </span>
                  <span
                    className={`dl-badge prod-status-${openCase.status
                      .toLowerCase()
                      .replace(/\s+/g, '-')}`}
                  >
                    {openCase.status}
                  </span>
                  <button
                    type="button"
                    className="dl-modal-close prod-work-close"
                    aria-label="Close case"
                    onClick={() => {
                      draftsRef.current.clear();
                      setSel(null);
                      setOpenCaseId(null);
                    }}
                  >
                    ×
                  </button>
                </header>
              );
            })()}

            <div className="prod-steps-wizard">
              <div className="prod-work-progressbar" aria-hidden="true">
                <span
                  style={{
                    width: `${
                      openCase.steps.length
                        ? Math.round(
                            (openCase.steps.filter((s) => s.statusCode === STEP_STATUS.Done)
                              .length /
                              openCase.steps.length) *
                              100,
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>

              <div className="prod-stage-detail">
                {!detail && (
                  <div className="dl-empty prod-detail-empty">
                    <i className="fa-solid fa-list-check" aria-hidden="true" />
                    <h3>No production steps</h3>
                    <p>This case has no steps to work on yet.</p>
                  </div>
                )}
                {detail && (
                  <div className="prod-detail-card">
                  <div className="prod-hstepper" ref={hstepperRef}>
                    <ol className="prod-hstepper-track">
                      {openCase.steps.map((s, idx) => {
                        const delayed = s.delay || s.statusCode === STEP_STATUS.Delayed;
                        const isDone = s.statusCode === STEP_STATUS.Done;
                        const inProgress = s.statusCode === STEP_STATUS.InProgress;
                        const state =
                          delayed || s.tatFlag
                            ? 'alert'
                            : isDone
                              ? 'done'
                              : inProgress
                                ? 'active'
                                : 'todo';
                        const current = detail.step.id === s.id;
                        return (
                          <li
                            key={s.id}
                            className={`prod-hstepper-step is-${state}${
                              current ? ' is-current' : ''
                            }`}
                          >
                            <button
                              type="button"
                              className="prod-hstepper-btn"
                              aria-current={current ? 'step' : undefined}
                              aria-label={`Step ${s.seq || idx + 1}: ${cleanStepName(s.name)} — ${
                                s.status
                              }`}
                              title={`${s.seq || idx + 1}. ${cleanStepName(s.name)}`}
                              onClick={() => setSel({ caseId: openCase.id, stepId: s.id })}
                            >
                              <span className="prod-hstepper-node">
                                {isDone ? (
                                  <i className="fa-solid fa-check" />
                                ) : state === 'alert' ? (
                                  <i className="fa-solid fa-exclamation" />
                                ) : (
                                  s.seq || idx + 1
                                )}
                              </span>
                              <span className="prod-hstepper-label">{cleanStepName(s.name)}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                  <div className="prod-step-select">
                    <Select
                      className="dl-select"
                      ariaLabel="Jump to step"
                      value={detail.step.id}
                      onChange={(v) => setSel({ caseId: openCase.id, stepId: v })}
                      options={openCase.steps.map((s, idx) => ({
                        value: s.id,
                        label: `${s.seq || idx + 1}. ${cleanStepName(s.name)} — ${s.status}`,
                      }))}
                    />
                  </div>
                  <div className="prod-detail-steptitle">
                    <span className="prod-detail-stepseq">
                      Step {detail.step.seq || stepIdx + 1}
                    </span>
                    <h3>{cleanStepName(detail.step.name)}</h3>
                    <span
                      className="prod-detail-badge"
                      style={{ background: statusColor(detail.step.status) }}
                    >
                      {detail.step.status}
                    </span>
                    <div className="prod-detail-nav">
                      <button
                        type="button"
                        aria-label="Previous step"
                        disabled={stepIdx <= 0}
                        onClick={() => goStep(-1)}
                      >
                        <i className="fa-solid fa-chevron-left" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next step"
                        disabled={stepIdx < 0 || stepIdx >= openCase.steps.length - 1}
                        onClick={() => goStep(1)}
                      >
                        <i className="fa-solid fa-chevron-right" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {isExceeding && !isDelayed && (
                    <div className="prod-banner">
                      <span>
                        <i className="fa-solid fa-triangle-exclamation" />{' '}
                        <strong>TAT BREACH:</strong> Step is exceeding benchmark.
                      </span>
                      <button className="prod-banner-btn" onClick={openDelayModal}>
                        Enter Delay Reason
                      </button>
                    </div>
                  )}
                  {isDelayed && (
                    <div className="prod-banner">
                      <span>
                        <i className="fa-solid fa-flag" />{' '}
                        {detail.step.delayReason
                          ? `DELAYED: ${detail.step.delayReason}`
                          : 'Marked as Delayed (Pending Reason)'}
                      </span>
                      <button className="prod-banner-btn" onClick={openDelayModal}>
                        {detail.step.delayReason ? 'Modify Reason' : 'Select Reason'}
                      </button>
                    </div>
                  )}

                  <div className="dl-form-section">
                    <span className="dl-form-section-ico">
                      <i className="fa-solid fa-folder-open" />
                    </span>
                    Case Information
                  </div>
                  <div className="prod-case-facts">
                    <Fact label="Patient" value={detail.c.patient} icon="user" />
                    {detail.c.patientCode && (
                      <Fact label="Patient Code" value={detail.c.patientCode} icon="id-card" />
                    )}
                    <Fact label="Service" value={detail.c.service} icon="wrench" />
                    <Fact label="Teeth" value={detail.c.teeth} icon="tooth" accent />
                    <Fact label="Doctor" value={detail.c.doctor} icon="user-doctor" />
                    <Fact label="Speciality" value={detail.c.subSpeciality} icon="hospital" />
                    <Fact label="Due Date" value={detail.c.delivery} icon="calendar-days" danger />
                    <Fact label="Priority" value={detail.c.priority} icon="flag" />
                    <Fact label="Status" value={detail.c.status} icon="circle-info" />
                    {detail.c.shade && <Fact label="Shade" value={detail.c.shade} icon="palette" />}
                    <Fact label="Request Date" value={detail.c.requestDate} icon="calendar-day" />
                    {detail.c.clinicalDescription && (
                      <Fact
                        label="Clinical Description"
                        value={detail.c.clinicalDescription}
                        icon="file-lines"
                      />
                    )}
                  </div>

                  <div className="dl-form-section">
                    <span className="dl-form-section-ico">
                      <i className="fa-solid fa-user-gear" />
                    </span>
                    Assignment &amp; Status
                  </div>
                  <div className="dl-grid-2">
                    <div className="dl-field-group prod-tech-search">
                      <label className="dl-label">Assigned Technician</label>
                      <div className={`dl-input-wrap${techSelected ? ' no-icon' : ''}`}>
                        {!techSelected && (
                          <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
                        )}
                        <input
                          className="dl-input"
                          placeholder="Search by name or email..."
                          value={techQuery}
                          onChange={(e) => {
                            const v = e.target.value;
                            setTechQuery(v);
                            setTechSelected(false);
                            if (!v.trim()) {
                              setFTech('');
                              updateDraft({ tech: '' });
                            }
                          }}
                        />
                      </div>
                      {techResults.length > 0 && (
                        <div className="prod-tech-results">
                          {techResults.map((u) => (
                            <button
                              key={u.systemuserid}
                              type="button"
                              className="prod-tech-item"
                              onClick={() => void pickTechnicianUser(u)}
                            >
                              <span className="prod-tech-item-name">{u.fullname || 'Unnamed user'}</span>
                              {u.internalemailaddress && (
                                <span className="prod-tech-item-email">{u.internalemailaddress}</span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="dl-field-group">
                      <label className="dl-label">Production Status</label>
                      <Select
                        value={String(fStatus)}
                        onChange={(vStr) => {
                          const v = Number(vStr);
                          setFStatus(v);
                          updateDraft({ status: v });
                          if (v === STEP_STATUS.Done && !fFinish) {
                            const now = toLocalInput(new Date().toISOString());
                            setFFinish(now);
                            updateDraft({ status: v, finish: now });
                          }
                        }}
                        options={STATUS_OPTIONS.map((o) => ({
                          value: String(o.value),
                          label: o.label,
                        }))}
                      />
                    </div>
                  </div>

                  <div className="dl-form-section">
                    <span className="dl-form-section-ico">
                      <i className="fa-solid fa-clock" />
                    </span>
                    Timeline
                  </div>
                  <div className="dl-grid-2">
                    <div className="dl-field-group">
                      <label className="dl-label">Started At</label>
                      <DateTimeInput
                        value={fStart}
                        max={fFinish || undefined}
                        onChange={(v) => {
                          setFStart(v);
                          updateDraft({ start: v });
                        }}
                      />
                    </div>
                    <div className="dl-field-group">
                      <label className="dl-label">Completed At</label>
                      <DateTimeInput
                        value={fFinish}
                        min={fStart || undefined}
                        onChange={(v) => {
                          setFFinish(v);
                          updateDraft({ finish: v });
                        }}
                      />
                    </div>
                  </div>

                  <div className="dl-form-section">
                    <span className="dl-form-section-ico">
                      <i className="fa-solid fa-flag" />
                    </span>
                    Delay Management
                  </div>
                  {isDelayed && (
                    <div className="dl-field-group">
                      <label className="dl-label">Delay Justification</label>
                      <textarea
                        className="dl-textarea"
                        value={fJust}
                        onChange={(e) => {
                          setFJust(e.target.value);
                          updateDraft({ just: e.target.value });
                        }}
                        placeholder="Enter details about why this step is delayed..."
                      />
                    </div>
                  )}
                  <div className="prod-delay-actions">
                    <button
                      type="button"
                      className={`dl-btn ${isDelayed ? 'dl-btn-danger' : 'dl-btn-ghost'} prod-flag-btn`}
                      onClick={openDelayModal}
                    >
                      <i className="fa-solid fa-flag" />{' '}
                      {isDelayed ? 'Update Delay Reason' : 'Flag as Delayed'}
                    </button>
                    {isDelayed && (
                      <button
                        type="button"
                        className="dl-btn dl-btn-ghost"
                        onClick={clearDelay}
                        disabled={actionSaving}
                      >
                        <i className="fa-solid fa-rotate-left" /> Clear Delay
                      </button>
                    )}
                  </div>
                  </div>
                )}
              </div>
            </div>

            <div className="dl-modal-footer prod-detail-footer">
              <button
                type="button"
                className="dl-btn prod-reject-btn"
                onClick={() => openReject(openCase.id, openCase.name)}
              >
                <i className="fa-solid fa-circle-xmark" aria-hidden="true" /> Reject
              </button>
              <div className="prod-detail-footer-right">
                {detail && (
                  <button
                    className="dl-btn dl-btn-primary prod-save-btn"
                    onClick={saveStep}
                    disabled={saving}
                  >
                    {saving ? (
                      <span className="dl-spinner" />
                    ) : (
                      <>
                        <i className="fa-solid fa-circle-check" aria-hidden="true" /> Save changes
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="dl-btn dl-btn-ghost"
                  onClick={() => {
                    draftsRef.current.clear();
                    setSel(null);
                    setOpenCaseId(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {delayOpen && (
        <div className="dl-modal-overlay" onClick={() => setDelayOpen(false)}>
          <div
            className="dl-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Flag delay"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dl-modal-header">
              <h2>Flag Delay</h2>
              <button
                type="button"
                className="dl-modal-close"
                aria-label="Close"
                onClick={() => setDelayOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="dl-modal-body">
              <div className="dl-field-group">
                <label className="dl-label">Delay Category</label>
                <Select
                  value={delayCat}
                  onChange={(v) => {
                    setDelayCat(v);
                    setDelayReasonId('');
                  }}
                  options={[
                    { value: '', label: '-- Select Category --' },
                    ...delayCategories.map((c) => ({ value: c, label: c })),
                  ]}
                />
              </div>
              <div className="dl-field-group">
                <label className="dl-label">Specific Reason</label>
                <Select
                  value={delayReasonId}
                  disabled={!delayCat}
                  onChange={setDelayReasonId}
                  options={[
                    { value: '', label: '-- Select Reason --' },
                    ...delayReasons
                      .filter((r) => r.dl_reasoncategory === delayCat)
                      .sort((a, b) => (a.dl_reason || '').localeCompare(b.dl_reason || ''))
                      .map((r) => ({ value: r.dl_delayreasonid, label: r.dl_reason || '' })),
                  ]}
                />
              </div>
              <div className="dl-field-group">
                <label className="dl-label">New Due Date (updates the case delivery date)</label>
                <DateTimeInput value={delayNewDue} onChange={setDelayNewDue} />
              </div>
            </div>
            <div className="dl-modal-footer">
              <button
                className="dl-btn dl-btn-primary"
                disabled={!delayReasonId || actionSaving}
                onClick={applyDelay}
              >
                {actionSaving ? <span className="dl-spinner" /> : 'Confirm Flag'}
              </button>
              <button
                className="dl-btn dl-btn-ghost"
                onClick={() => setDelayOpen(false)}
                disabled={actionSaving}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {rejectOpen && (
        <div className="dl-modal-overlay" onClick={() => setRejectOpen(false)}>
          <div
            className="dl-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Reject case"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dl-modal-header">
              <h2>Reject Case</h2>
              <button
                type="button"
                className="dl-modal-close"
                aria-label="Close"
                onClick={() => setRejectOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="dl-modal-body">
              <p className="prod-reject-sub">Rejecting: {rejectFor?.name || 'this case'}</p>
              <div className="dl-field-group">
                <label className="dl-label">Rejection Reason *</label>
                <textarea
                  className="dl-textarea"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Describe why this case is being rejected..."
                />
              </div>
            </div>
            <div className="dl-modal-footer">
              <button
                className="dl-btn dl-btn-danger"
                disabled={!rejectReason.trim() || actionSaving}
                onClick={submitReject}
              >
                {actionSaving ? (
                  <span className="dl-spinner" />
                ) : (
                  <>
                    <i className="fa-solid fa-circle-xmark" /> Confirm Rejection
                  </>
                )}
              </button>
              <button
                className="dl-btn dl-btn-ghost"
                onClick={() => setRejectOpen(false)}
                disabled={actionSaving}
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

function Fact({
  label,
  value,
  icon,
  accent,
  danger,
  wide,
}: {
  label: string;
  value: string;
  icon: string;
  accent?: boolean;
  danger?: boolean;
  wide?: boolean;
}) {
  return (
    <div className={`prod-fact${wide ? ' prod-fact-wide' : ''}`}>
      <div className="dl-label">{label}</div>
      <div
        className="prod-fact-val"
        style={accent ? { color: 'var(--primary)' } : danger ? { color: 'var(--danger)' } : undefined}
      >
        <i className={`fa-solid fa-${icon}`} /> {value}
      </div>
    </div>
  );
}
