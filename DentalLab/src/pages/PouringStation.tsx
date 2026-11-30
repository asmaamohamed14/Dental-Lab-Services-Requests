import { useCallback, useEffect, useMemo, useState } from 'react';
import './PouringStation.css';
import { Dl_pouringsService } from '../lib/crossOrgServices';
import type { Dl_pourings } from '../generated/models/Dl_pouringsModel';
import { Dl_caserequestsdl_status } from '../generated/models/Dl_caserequestsModel';
import { rows, fmtDate, POURING_STATUS, MAX_PAGE } from '../lib/dv';
import { loadRefs, caseRecord, patientName, patientCode, type Refs } from '../lib/refs';
import { ListSkeleton, ErrorState, Pager } from '../lib/ui';
import { useOnEscape } from '../lib/hooks';
import { useToast } from '../lib/toast';

type UpdatePayload = Parameters<typeof Dl_pouringsService.update>[1];

function caseStatusClass(status: string): string {
  const s = status.toLowerCase();
  if (s.includes('new')) return 'dl-badge-new';
  if (s.includes('progress')) return 'dl-badge-prog';
  if (s.includes('remake') || s.includes('delay') || s.includes('reject')) return 'dl-badge-danger';
  if (s.includes('complete') || s.includes('done')) return 'dl-badge-success';
  return 'dl-badge-muted';
}

function statusKey(status: string): string {
  const s = status.toLowerCase();
  if (s.includes('fail remake')) return 'fail-remake';
  if (s.includes('reject')) return 'rejected';
  if (s.includes('remake') || s.includes('delay')) return 'remake';
  if (s.includes('progress')) return 'prog';
  if (s.includes('complete') || s.includes('done')) return 'done';
  if (s.includes('new')) return 'new';
  return 'other';
}

const FILTERS: Array<{ key: string; label: string }> = [
  { key: 'new', label: 'New' },
  { key: 'remake', label: 'Remake' },
  { key: 'fail-remake', label: 'Fail Remake' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'prog', label: 'In Progress' },
  { key: 'done', label: 'Done' },
  { key: 'other', label: 'Other' },
];

export function PouringStation() {
  const { showToast, toastNode } = useToast();
  const [tasks, setTasks] = useState<Dl_pourings[]>([]);
  const [refs, setRefs] = useState<Refs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [quickSavingId, setQuickSavingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ task: Dl_pourings; status: number } | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pourings, r] = await Promise.all([
        rows(
          Dl_pouringsService.getAll({
            // See the matching comment in Dashboard.tsx.
            select: [
              'dl_pouringid',
              '_dl_case_value',
              'dl_name',
              'dl_pouringstatus',
              'statecode',
              'createdon',
            ],
            orderBy: ['createdon desc'],
            maxPageSize: MAX_PAGE,
          }),
        ),
        loadRefs(['cases', 'patients2']),
      ]);
      // See the matching comment in Dashboard.tsx.
      const { patients } = await loadRefs(['patients'], {
        patientIds: [...r.cases.values()].map((c) => c._dl_patientksa_value),
      });
      setTasks(
        pourings.filter(
          (p) =>
            p.statecode === 0 &&
            (p.dl_pouringstatus == null || p.dl_pouringstatus === POURING_STATUS.NotDone),
        ),
      );
      setRefs({ ...r, patients });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load pouring tasks');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = (t: Dl_pourings) => {
    const c = refs ? caseRecord(refs, t._dl_case_value) : undefined;
    return c?.dl_name || t.dl_name || 'No Case ID';
  };
  const patientOf = (t: Dl_pourings) => {
    const c = refs ? caseRecord(refs, t._dl_case_value) : undefined;
    return refs && c ? patientName(refs, c) : '';
  };
  const patientCodeOf = (t: Dl_pourings) => {
    const c = refs ? caseRecord(refs, t._dl_case_value) : undefined;
    return refs && c ? patientCode(refs, c) : '';
  };
  const statusOf = (t: Dl_pourings): string => {
    const c = refs ? caseRecord(refs, t._dl_case_value) : undefined;
    if (c?.dl_status != null) return Dl_caserequestsdl_status[c.dl_status] ?? 'New';
    return 'New';
  };

  useOnEscape(!!confirmAction, () => setConfirmAction(null));

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of tasks) {
      const k = statusKey(statusOf(t));
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, refs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== 'all' && statusKey(statusOf(t)) !== statusFilter) return false;
      if (!q) return true;
      return (
        nameOf(t).toLowerCase().includes(q) ||
        patientOf(t).toLowerCase().includes(q) ||
        statusOf(t).toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, search, statusFilter, refs]);

  const RAIL_PAGE = 15;
  const [railPage, setRailPage] = useState(0);
  useEffect(() => setRailPage(0), [search, statusFilter]);
  const railPageCount = Math.max(1, Math.ceil(filtered.length / RAIL_PAGE));
  const railPage_ = Math.min(railPage, railPageCount - 1);
  const pagedTasks = filtered.slice(
    railPage_ * RAIL_PAGE,
    railPage_ * RAIL_PAGE + RAIL_PAGE,
  );

  async function quickSet(task: Dl_pourings, status: number) {
    setQuickSavingId(task.dl_pouringid);
    try {
      const payload: Record<string, unknown> = { dl_pouringstatus: status };
      payload.dl_completiondate = status === POURING_STATUS.Done ? new Date().toISOString() : null;
      await Dl_pouringsService.update(task.dl_pouringid, payload as UpdatePayload);
      showToast(status === POURING_STATUS.Done ? 'Marked as Done' : 'Marked as Not Done');
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setQuickSavingId(null);
    }
  }

  async function confirmQuickSet() {
    if (!confirmAction) return;
    const { task, status } = confirmAction;
    setConfirmAction(null);
    await quickSet(task, status);
  }

  return (
    <div className="pour">
      <header className="pour-topbar">
        <div className="dl-brand">
          <div className="dl-brand-icon">
            <i className="fa-solid fa-flask-vial" />
          </div>
          <div className="dl-brand-name">Pouring Station</div>
        </div>
      </header>

      <div className="pour-board">
        <div className="pour-list-head">
          <span className="pour-list-title">
            <i className="fa-solid fa-layer-group" aria-hidden="true" /> Active tasks
          </span>
        </div>

        <div className="pour-filters-row">
          <div className="pour-topbar-search dl-search">
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search active cases"
              placeholder="Search active cases..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!loading && !error && tasks.length > 0 && (
            <div className="pour-filters" role="group" aria-label="Filter by status">
              <button
                type="button"
                className={`pour-filter${statusFilter === 'all' ? ' active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                All <span className="pour-filter-n">{tasks.length}</span>
              </button>
              {FILTERS.filter((f) => counts[f.key]).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`pour-filter is-${f.key}${statusFilter === f.key ? ' active' : ''}`}
                  onClick={() => setStatusFilter(f.key)}
                >
                  {f.label} <span className="pour-filter-n">{counts[f.key]}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {loading && <ListSkeleton rows={8} />}
        {!loading && error && <ErrorState message={error} onRetry={() => void load()} />}
        {!loading && !error && filtered.length === 0 && (
          <div className="pour-list-empty">
            {search || statusFilter !== 'all'
              ? 'No tasks match your filter.'
              : 'No active pouring tasks.'}
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="pour-grid">
            {pagedTasks.map((t) => {
              const cs = statusOf(t);
              const isQuickSaving = quickSavingId === t.dl_pouringid;
              return (
                <div key={t.dl_pouringid} className={`pour-card is-${statusKey(cs)}`}>
                  <div className="pour-card-main">
                    <span className="pour-card-top">
                      <span className="pour-card-title">
                        <span className="pour-card-tag" aria-hidden="true" />
                        <span className="pour-card-case">{patientOf(t) || 'Unknown Patient'}</span>
                        {patientCodeOf(t) && (
                          <span className="pour-card-code">{patientCodeOf(t)}</span>
                        )}
                      </span>
                      <span className={`dl-badge pour-card-badge ${caseStatusClass(cs)}`}>{cs}</span>
                    </span>
                    <span className="pour-card-sub">
                      <span className="pour-card-sub-ico">
                        <i className="fa-solid fa-file-signature" aria-hidden="true" />
                      </span>
                      <span className="pour-card-sub-text">
                        <span className="pour-card-patient">Case {nameOf(t)}</span>
                        <span className="pour-card-date">{fmtDate(t.createdon)}</span>
                      </span>
                      <button
                        type="button"
                        className="pour-card-btn done"
                        disabled={isQuickSaving}
                        aria-label={`Mark case ${nameOf(t)} as Done`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmAction({ task: t, status: POURING_STATUS.Done });
                        }}
                      >
                        {isQuickSaving ? (
                          <span className="dl-spinner" />
                        ) : (
                          <>
                            <i className="fa-solid fa-check" aria-hidden="true" /> Done
                          </>
                        )}
                      </button>
                    </span>
                  </div>
                </div>
              );
            })}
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

      {confirmAction && (
        <div className="dl-modal-overlay" onClick={() => setConfirmAction(null)}>
          <div
            className="dl-modal pour-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm pouring result"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dl-modal-header">
              <h2>Confirm Result</h2>
              <button
                type="button"
                className="dl-modal-close"
                aria-label="Close"
                onClick={() => setConfirmAction(null)}
              >
                ×
              </button>
            </div>
            <div className="dl-modal-body">
              <p className="pour-confirm-text">
                Mark <strong>Case {nameOf(confirmAction.task)}</strong> as{' '}
                <strong>{confirmAction.status === POURING_STATUS.Done ? 'Done' : 'Not Done'}</strong>?
              </p>
            </div>
            <div className="dl-modal-footer">
              <button
                type="button"
                className="dl-btn dl-btn-primary"
                onClick={() => void confirmQuickSet()}
              >
                <i className="fa-solid fa-check" aria-hidden="true" /> Confirm
              </button>
              <button type="button" className="dl-btn dl-btn-ghost" onClick={() => setConfirmAction(null)}>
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
