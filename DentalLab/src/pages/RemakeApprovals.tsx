import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './RemakeApprovals.css';
import { Dl_remakeapprovalsesService, Dl_caserequestsService } from '../lib/crossOrgServices';
import type { Dl_remakeapprovalses } from '../generated/models/Dl_remakeapprovalsesModel';
import { rows, ADVISOR_DECISION, CASE_STATUS, MAX_PAGE, REMAKE_FLAG } from '../lib/dv';
import {
  loadRefs,
  patientName,
  specialityName,
  serviceName,
  remakeReasonName,
  teethLabel,
  caseName,
  caseRecord,
  type Refs,
} from '../lib/refs';
import { ListSkeleton, ErrorState, Pager, Select } from '../lib/ui';
import { useOnEscape } from '../lib/hooks';
import { useToast } from '../lib/toast';

type CaseUpdate = Parameters<typeof Dl_caserequestsService.update>[1];

interface Row {
  id: string;
  name: string;
  caseId?: string;
  caseName: string;
  patient: string;
  subSpeciality: string;
  service: string;
  tooth: string;
  reason: string;
  remakeNotes: string;
  decision?: number;
  decisionText: string;
  justification: string;
}

function toRow(a: Dl_remakeapprovalses, refs: Refs): Row {
  const c = caseRecord(refs, a._dl_case_value);
  return {
    id: a.dl_remakeapprovalsid,
    name: a.dl_name || 'Remake Request',
    caseId: a._dl_case_value,
    caseName: caseName(refs, a._dl_case_value) || 'N/A',
    patient: patientName(refs, c) === 'N/A' ? 'Unknown Patient' : patientName(refs, c),
    subSpeciality: specialityName(refs, c?._dl_subspeciality_value),
    service: serviceName(refs, c?._dl_services_value),
    tooth: teethLabel(c?.dl_tooth21),
    reason:
      c?.dl_remakereasontext ||
      remakeReasonName(refs, c?._dl_remakereason_value) ||
      'No reason specified',
    remakeNotes: c?.dl_remakenotes || '',
    decision: a.dl_advisordecision,
    decisionText:
      a.dl_advisordecision === ADVISOR_DECISION.Approve
        ? 'Approved'
        : a.dl_advisordecision === ADVISOR_DECISION.Reject
          ? 'Rejected'
          : 'Pending',
    justification: a.dl_advisorjustification || '',
  };
}

function decisionKey(r: Row): string {
  if (r.decision === ADVISOR_DECISION.Approve) return 'approve';
  if (r.decision === ADVISOR_DECISION.Reject) return 'reject';
  return 'pending';
}
function decisionBadgeClass(r: Row): string {
  if (r.decision === ADVISOR_DECISION.Approve) return 'dl-badge-success';
  if (r.decision === ADVISOR_DECISION.Reject) return 'dl-badge-rejected';
  return 'dl-badge-muted';
}

type StatusFilter = 'all' | 'pending' | 'approve' | 'reject';

export function RemakeApprovals({ openApprovalId }: { openApprovalId?: string } = {}) {
  const { showToast, toastNode } = useToast();
  const [list, setList] = useState<Row[]>([]);
  const [refs, setRefs] = useState<Refs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [justification, setJustification] = useState('');
  const [rejectReasonId, setRejectReasonId] = useState('');
  // clicking Reject the first time just reveals the reason field below
  // (nothing to submit yet); the field only needs to exist once rejecting
  // is actually the intent, not on every open
  const [rejecting, setRejecting] = useState(false);
  const [saving, setSaving] = useState(false);
  // `saving` (React state) is not a reliable re-entrancy lock: a second call
  // to submit() fired in the same tick (two click events processed before
  // React re-renders) still reads the stale `saving = false` from its own
  // closure. A ref's `.current` is mutated synchronously and shared across
  // every closure, so it actually blocks a same-tick double-invocation.
  const submittingRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [approvals, r] = await Promise.all([
        rows(
          Dl_remakeapprovalsesService.getAll({
            // See the matching comment in Dashboard.tsx.
            select: [
              'dl_remakeapprovalsid',
              '_dl_case_value',
              'dl_name',
              'dl_advisordecision',
              'dl_advisorjustification',
              'createdon',
            ],
            orderBy: ['createdon desc'],
            maxPageSize: MAX_PAGE,
          }),
        ),
        loadRefs(['cases', 'patients2', 'services', 'specialities', 'remakeReasons']),
      ]);
      // See the matching comment in Dashboard.tsx.
      const { patients } = await loadRefs(['patients'], {
        patientIds: [...r.cases.values()].map((c) => c._dl_patientksa_value),
      });
      const fullRefs: Refs = { ...r, patients };
      setRefs(fullRefs);

      // The Dataverse "DL-RemakeApproval" flow (triggered on dl_remakeflag =
      // Yes) has been observed firing twice for a single update — confirmed
      // via its run history, two runs with the identical startTime, for
      // nearly every remake submitted. That creates two pending approval
      // rows for the same case, and approving each one independently would
      // create two replacement cases. Until that flow is fixed at the
      // source, collapse same-case PENDING duplicates here so only the
      // earliest one is ever shown/actionable — already-decided rows (real
      // multi-cycle remake history) are left untouched.
      const earliestPendingIdByCase = new Map<string, { id: string; time: number }>();
      for (const a of approvals) {
        if (a.dl_advisordecision != null || !a._dl_case_value) continue;
        const time = a.createdon ? new Date(a.createdon).getTime() : 0;
        const existing = earliestPendingIdByCase.get(a._dl_case_value);
        if (!existing || time < existing.time) {
          earliestPendingIdByCase.set(a._dl_case_value, { id: a.dl_remakeapprovalsid, time });
        }
      }
      const deduped = approvals.filter((a) => {
        if (a.dl_advisordecision != null || !a._dl_case_value) return true;
        return earliestPendingIdByCase.get(a._dl_case_value)?.id === a.dl_remakeapprovalsid;
      });

      setList(deduped.map((a) => toRow(a, fullRefs)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load remake approvals');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => list.find((r) => r.id === selectedId) ?? null,
    [list, selectedId],
  );

  // deep-linked from the advisor-notification email (?approvalId=<guid>) —
  // open that record as soon as it shows up in the loaded list, once
  const [deepLinkHandled, setDeepLinkHandled] = useState(false);
  useEffect(() => {
    if (!openApprovalId || deepLinkHandled || loading) return;
    if (list.some((r) => r.id === openApprovalId)) {
      setSelectedId(openApprovalId);
      setDeepLinkHandled(true);
    }
  }, [openApprovalId, list, loading, deepLinkHandled]);

  useEffect(() => {
    setJustification(selected?.justification ?? '');
    setRejectReasonId('');
    setRejecting(false);
  }, [selected]);

  useOnEscape(!!selected, () => setSelectedId(null));

  const counts = useMemo(() => {
    const m = { pending: 0, approve: 0, reject: 0 };
    for (const r of list) m[decisionKey(r) as keyof typeof m] += 1;
    return m;
  }, [list]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((r) => {
      if (statusFilter !== 'all' && decisionKey(r) !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.patient.toLowerCase().includes(q) ||
        r.caseName.toLowerCase().includes(q) ||
        r.subSpeciality.toLowerCase().includes(q)
      );
    });
  }, [list, search, statusFilter]);

  const RAIL_PAGE = 15;
  const [railPage, setRailPage] = useState(0);
  useEffect(() => setRailPage(0), [search, statusFilter]);
  const railPageCount = Math.max(1, Math.ceil(filtered.length / RAIL_PAGE));
  const railPage_ = Math.min(railPage, railPageCount - 1);
  const pagedList = filtered.slice(
    railPage_ * RAIL_PAGE,
    railPage_ * RAIL_PAGE + RAIL_PAGE,
  );

  const reasonsByCategory = useMemo(() => {
    const groups = new Map<string, Array<{ id: string; label: string }>>();
    if (refs) {
      for (const r of refs.remakeReasons.values()) {
        const cat = r.dl_reasoncategory || 'Other';
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat)!.push({ id: r.dl_remakereasonid, label: r.dl_reason || 'Reason' });
      }
    }
    return groups;
  }, [refs]);

  const locked = selected?.decision != null;

  async function submit(d: number) {
    // hard, synchronous guard against a second invocation creating a second
    // replacement case (see the comment on submittingRef above)
    if (submittingRef.current) return;
    if (!selected) return;
    if (d === ADVISOR_DECISION.Reject && !rejectReasonId) {
      showToast('Please select a Remake Reason before rejecting.');
      return;
    }
    submittingRef.current = true;
    setSaving(true);
    try {
      // the approval-row update and the case update below are independent —
      // run them together instead of waterfalling two cross-environment round trips
      const approvalWrite = Dl_remakeapprovalsesService.update(selected.id, {
        dl_advisordecision: d as 121840000 | 121840001,
        dl_advisorjustification: justification,
        dl_advisordecisionat: new Date().toISOString(),
      });

      // IMPORTANT: this code must NOT create the replacement case itself.
      // A Dataverse flow, "DL-RemakeCreate", already does exactly that: it
      // triggers on dl_remakeapprovals whenever dl_advisordecision changes
      // and builds the replacement dl_caserequests row (same clinical
      // details, status = Remake) from the linked case. The approvalWrite
      // below is what fires it. If this code also created a case here, every
      // approve would produce two independent replacement cases — which is
      // exactly the duplicate-case bug this comment is here to prevent
      // reintroducing. All this code should do is record the decision and
      // resolve the OLD case's status; the flow owns creating the new one.
      const writes: Promise<unknown>[] = [approvalWrite];
      if (selected.caseId) {
        const casePayload: Record<string, unknown> = {
          // clear the pending flag either way — a decided case is free to be
          // flagged for remake again later without looking stuck "pending"
          dl_remakeflag: REMAKE_FLAG.No,
          dl_status: d === ADVISOR_DECISION.Approve ? CASE_STATUS.FailRemake : CASE_STATUS.Rejected,
        };
        if (d === ADVISOR_DECISION.Reject && rejectReasonId) {
          casePayload['dl_RemakeReason@odata.bind'] = `/dl_remakereasons(${rejectReasonId})`;
        }
        writes.push(Dl_caserequestsService.update(selected.caseId, casePayload as CaseUpdate));
      }
      await Promise.all(writes);

      showToast('Decision submitted and case status updated');
      setSelectedId(null);
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Submission failed');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  const FILTERS: Array<{ key: StatusFilter; label: string; n: number }> = [
    { key: 'pending', label: 'Pending', n: counts.pending },
    { key: 'approve', label: 'Approved', n: counts.approve },
    { key: 'reject', label: 'Rejected', n: counts.reject },
  ];

  return (
    <div className="rmk">
      <header className="rmk-topbar">
        <div className="dl-brand">
          <div className="dl-brand-icon">
            <i className="fa-solid fa-rotate-left" />
          </div>
          <div className="dl-brand-name">Remake Approvals</div>
        </div>
      </header>

      <div className="rmk-board">
        <div className="rmk-list-head">
          <span className="rmk-list-title">
            <i className="fa-solid fa-file-signature" aria-hidden="true" /> Requests
          </span>
        </div>

        <div className="rmk-filters-row">
          <div className="rmk-topbar-search dl-search">
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search remake requests"
              placeholder="Search by patient, case or speciality..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!loading && !error && list.length > 0 && (
            <div className="rmk-filters" role="group" aria-label="Filter by decision">
              <button
                type="button"
                className={`rmk-filter${statusFilter === 'all' ? ' active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                All <span className="rmk-filter-n">{list.length}</span>
              </button>
              {FILTERS.filter((f) => f.n).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`rmk-filter is-${f.key}${statusFilter === f.key ? ' active' : ''}`}
                  onClick={() => setStatusFilter(f.key)}
                >
                  {f.label} <span className="rmk-filter-n">{f.n}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {loading && <ListSkeleton rows={8} />}
        {!loading && error && <ErrorState message={error} onRetry={() => void load()} />}
        {!loading && !error && filtered.length === 0 && (
          <div className="rmk-list-empty">
            {search || statusFilter !== 'all'
              ? 'No requests match your filter.'
              : 'No remake requests.'}
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="rmk-grid">
            {pagedList.map((a) => (
              <button
                type="button"
                key={a.id}
                className={`rmk-card is-${decisionKey(a)}`}
                onClick={() => setSelectedId(a.id)}
              >
                <span className="rmk-card-top">
                  <span className="rmk-card-title">
                    <span className="rmk-card-tag" aria-hidden="true" />
                    <span className="rmk-card-name">{a.patient}</span>
                  </span>
                  <span className={`dl-badge rmk-card-badge ${decisionBadgeClass(a)}`}>
                    {a.decisionText}
                  </span>
                </span>
                <span className="rmk-card-sub">
                  <span className="rmk-card-sub-ico">
                    <i className="fa-solid fa-file-signature" aria-hidden="true" />
                  </span>
                  <span className="rmk-card-sub-text">
                    Case {a.caseName} · {a.subSpeciality}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}

        {!loading && !error && (
          <Pager
            page={railPage_}
            pageCount={railPageCount}
            total={filtered.length}
            pageSize={RAIL_PAGE}
            onPage={setRailPage}
          />
        )}
      </div>

      {selected && (
        <div className="dl-modal-overlay" onClick={() => setSelectedId(null)}>
          <div
            className="dl-modal rmk-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Remake approval request"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dl-modal-header">
              <h2>
                <i className="fa-solid fa-file-signature" aria-hidden="true" /> {selected.patient}
              </h2>
              <button
                type="button"
                className="dl-modal-close"
                aria-label="Close"
                onClick={() => setSelectedId(null)}
              >
                ×
              </button>
            </div>

            <div className="dl-modal-body">
              <div className="rmk-work-head">
                <div className="rmk-work-headtext">
                  <span className="rmk-work-eyebrow">Remake Approval Request</span>
                  <h1>{selected.patient}</h1>
                  <span className="rmk-work-subline">
                    Case {selected.caseName} · {selected.subSpeciality}
                  </span>
                </div>
                <span className={`dl-badge ${decisionBadgeClass(selected)}`}>
                  {selected.decisionText}
                </span>
              </div>

              <div className="rmk-section-title">Case Information</div>
              <dl className="rmk-facts">
                <div className="rmk-fact-row">
                  <span className="rmk-fact-ico">
                    <i className="fa-solid fa-tooth" aria-hidden="true" />
                  </span>
                  <dt>Tooth Selected</dt>
                  <dd className="accent">{selected.tooth}</dd>
                </div>
                <div className="rmk-fact-row">
                  <span className="rmk-fact-ico">
                    <i className="fa-solid fa-hospital" aria-hidden="true" />
                  </span>
                  <dt>Sub Speciality</dt>
                  <dd>{selected.subSpeciality}</dd>
                </div>
                <div className="rmk-fact-row">
                  <span className="rmk-fact-ico">
                    <i className="fa-solid fa-wrench" aria-hidden="true" />
                  </span>
                  <dt>Service</dt>
                  <dd>{selected.service}</dd>
                </div>
                <div className="rmk-fact-row">
                  <span className="rmk-fact-ico">
                    <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
                  </span>
                  <dt>Remake Reason</dt>
                  <dd>
                    {selected.reason}
                    {selected.remakeNotes && (
                      <span className="rmk-fact-note">"{selected.remakeNotes}"</span>
                    )}
                  </dd>
                </div>
              </dl>

              <div className="rmk-section-title">
                Advisor Decision
                {locked && (
                  <span className="rmk-locked">
                    <i className="fa-solid fa-lock" aria-hidden="true" /> Locked
                  </span>
                )}
              </div>

              {!locked && rejecting && (
                <div className="rmk-reject-box">
                  <div className="dl-field-group">
                    <label className="dl-label">New Remake Reason (required to Reject)</label>
                    <Select
                      value={rejectReasonId}
                      onChange={setRejectReasonId}
                      options={[
                        { value: '', label: '— Select a Remake Reason —' },
                        ...[...reasonsByCategory.entries()].flatMap(([cat, rs]) =>
                          rs.map((r) => ({ value: r.id, label: r.label, group: cat })),
                        ),
                      ]}
                    />
                  </div>
                </div>
              )}

              <div className="dl-field-group rmk-just">
                <label className="dl-label">Decision Justification</label>
                {locked ? (
                  <p className="rmk-just-ro">
                    {justification || 'No justification was recorded.'}
                  </p>
                ) : (
                  <textarea
                    className="dl-textarea"
                    rows={3}
                    value={justification}
                    onChange={(e) => setJustification(e.target.value)}
                    placeholder="Enter reason for approval or rejection..."
                  />
                )}
              </div>
            </div>

            <div className="dl-modal-footer">
              {locked ? (
                <div className="rmk-final">
                  <i className="fa-solid fa-lock" aria-hidden="true" /> This decision has been
                  finalized.
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="dl-btn dl-btn-success rmk-submit"
                    onClick={() => submit(ADVISOR_DECISION.Approve)}
                    disabled={saving || rejecting}
                  >
                    {saving ? (
                      <span className="dl-spinner" />
                    ) : (
                      <>
                        <i className="fa-solid fa-check" aria-hidden="true" /> Approve
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="dl-btn dl-btn-danger rmk-submit"
                    onClick={() => {
                      // first click just reveals the required reason field;
                      // the second click (now that it's visible) submits
                      if (!rejecting) {
                        setRejecting(true);
                        return;
                      }
                      submit(ADVISOR_DECISION.Reject);
                    }}
                    disabled={saving}
                  >
                    {saving ? (
                      <span className="dl-spinner" />
                    ) : (
                      <>
                        <i className="fa-solid fa-xmark" aria-hidden="true" />{' '}
                        {rejecting ? 'Confirm Reject' : 'Reject'}
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {toastNode}
    </div>
  );
}
