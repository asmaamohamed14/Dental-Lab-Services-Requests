import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import './Performance.css';
import { Dl_casestepsService, Dl_caserequestsService } from '../lib/crossOrgServices';
import { rows, initials, fmtDate, CASE_STATUS, STEP_STATUS, MAX_PAGE } from '../lib/dv';
import {
  loadRefs,
  patientName,
  technicianName,
  delayReasonName,
  remakeReasonName,
  userName,
  serviceName,
  specialityName,
  teethLabel,
  caseName,
  caseRecord,
  stepName,
} from '../lib/refs';
import { TableSkeleton, ErrorState, Pager, Select } from '../lib/ui';

type Tab = 'bottlenecks' | 'productivity' | 'remakes';
type IssueFilter = 'all' | 'exceeding' | 'delayed';
type Period = 'daily' | 'weekly';

interface Bottleneck {
  caseNum: string;
  patient: string;
  step: string;
  tech: string;
  isHold: boolean;
  reason: string;
}
interface TechRow {
  name: string;
  count: number;
  totalAssigned: number;
  workDays: number;
  avg: string;
  efficiency: number;
}
interface RemakeRow {
  caseNum: string;
  patient: string;
  status: string;
  doctor: string;
  service: string;
  subSpeciality: string;
  teeth: string;
  reason: string;
  notes: string;
  requestDate: string;
  dueDate: string;
}

function csvSafe(v: unknown): string {
  const t = String(v ?? '');
  return /^[=+\-@]/.test(t) ? `'${t}` : t;
}

function exportExcel(filename: string, title: string, headers: string[], data: string[][]) {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const head = headers.map((h) => `<th style="background:#A08561;color:#fff;">${esc(h)}</th>`).join('');
  const body = data
    .map((r) => `<tr>${r.map((c) => `<td>${esc(csvSafe(c))}</td>`).join('')}</tr>`)
    .join('');
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body><table border="1"><tr><th colspan="${headers.length}" style="background:#2B170C;color:#fff;font-size:16px;">${esc(title)}</th></tr><tr><td colspan="${headers.length}">Generated ${esc(new Date().toLocaleString())}</td></tr><tr>${head}</tr>${body}</table></body></html>`;
  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function periodRange(base: Date, period: Period): { start: string; end: string; label: string } {
  let s: Date;
  let e: Date;
  if (period === 'daily') {
    s = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    e = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 23, 59, 59);
  } else {
    const day = base.getDay();
    const sd = new Date(base);
    sd.setDate(base.getDate() - day);
    s = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate());
    const ed = new Date(sd);
    ed.setDate(sd.getDate() + 4);
    e = new Date(ed.getFullYear(), ed.getMonth(), ed.getDate(), 23, 59, 59);
  }
  return {
    start: s.toISOString(),
    end: e.toISOString(),
    label: `${s.toLocaleDateString()} - ${e.toLocaleDateString()}`,
  };
}

export function Performance() {
  const [tab, setTab] = useState<Tab>('bottlenecks');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // bottlenecks
  const [bottlenecks, setBottlenecks] = useState<Bottleneck[]>([]);
  const [issueFilter, setIssueFilter] = useState<IssueFilter>('all');
  const [techFilter, setTechFilter] = useState('all');

  // productivity
  const [techRows, setTechRows] = useState<TechRow[]>([]);
  const [period, setPeriod] = useState<Period>('daily');
  const [pickedDate, setPickedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rangeLabel, setRangeLabel] = useState('');

  // remake report
  const [remakeRows, setRemakeRows] = useState<RemakeRow[]>([]);
  const [remakeSearch, setRemakeSearch] = useState('');
  const [collapsedRemakeGroups, setCollapsedRemakeGroups] = useState<Set<string>>(new Set());

  const loadRemakes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cases, refs] = await Promise.all([
        rows(
          Dl_caserequestsService.getAll({
            // See the matching comment in Dashboard.tsx — this loader only needs
            // the fields the Remake Report table/export actually displays.
            select: [
              'dl_caserequestid',
              'dl_name',
              'dl_status',
              'dl_tooth21',
              'dl_remakereasontext',
              'dl_remakenotes',
              'dl_requestdatetime',
              'dl_deliverydate',
              'createdon',
              '_dl_doctor_value',
              '_dl_patientksa_value',
              '_dl_services_value',
              '_dl_subspeciality_value',
              '_dl_remakereason_value',
            ],
            orderBy: ['createdon desc'],
            maxPageSize: MAX_PAGE,
          }),
        ),
        loadRefs(['patients2', 'users', 'services', 'specialities', 'remakeReasons']),
      ]);
      // See the matching comment in Dashboard.tsx.
      const { patients } = await loadRefs(['patients'], {
        patientIds: cases.map((c) => c._dl_patientksa_value),
      });
      Object.assign(refs, { patients });
      // include both the active Remake (the new case) and Fail Remake (the
      // superseded old case) so a patient's full remake history groups together
      const remakes = cases.filter(
        (c) => c.dl_status === CASE_STATUS.Remake || c.dl_status === CASE_STATUS.FailRemake,
      );
      setRemakeRows(
        remakes.map((c) => ({
          caseNum: c.dl_name || 'N/A',
          patient: patientName(refs, c),
          status: c.dl_status === CASE_STATUS.FailRemake ? 'Fail Remake' : 'Remake',
          doctor: userName(refs, c._dl_doctor_value),
          service: serviceName(refs, c._dl_services_value),
          subSpeciality: specialityName(refs, c._dl_subspeciality_value),
          teeth: teethLabel(c.dl_tooth21),
          reason: c.dl_remakereasontext || remakeReasonName(refs, c._dl_remakereason_value) || '',
          notes: c.dl_remakenotes || '',
          requestDate: fmtDate(c.dl_requestdatetime),
          dueDate: fmtDate(c.dl_deliverydate),
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load remake report');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBottlenecks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allSteps, refs] = await Promise.all([
        rows(
          Dl_casestepsService.getAll({
            // See the matching comment in Dashboard.tsx — the Bottleneck
            // Registry only reads these fields per step.
            select: [
              'dl_casestepid',
              '_dl_case_value',
              '_dl_step_value',
              'dl_name',
              '_dl_assignedtechnician_value',
              'dl_delayflag',
              'dl_delayreasontext',
              '_dl_delayreason_value',
              'dl_delayjustification',
              'dl_tatflag',
              'createdon',
            ],
            orderBy: ['createdon desc'],
            maxPageSize: MAX_PAGE,
          }),
        ),
        loadRefs(['cases', 'patients2', 'serviceSteps', 'technicians', 'delayReasons']),
      ]);
      // See the matching comment in Dashboard.tsx.
      const { patients } = await loadRefs(['patients'], {
        patientIds: [...refs.cases.values()].map((c) => c._dl_patientksa_value),
      });
      Object.assign(refs, { patients });
      const steps = allSteps.filter((s) => s.dl_tatflag === true);
      setBottlenecks(
        steps.map((s) => {
          const c = caseRecord(refs, s._dl_case_value);
          return {
            caseNum: caseName(refs, s._dl_case_value) || 'N/A',
            patient: patientName(refs, c),
            step: stepName(refs, s._dl_step_value, s.dl_name),
            tech: technicianName(refs, s._dl_assignedtechnician_value),
            isHold: !!s.dl_delayflag,
            reason:
              s.dl_delayreasontext ||
              delayReasonName(refs, s._dl_delayreason_value) ||
              s.dl_delayjustification ||
              '',
          };
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load bottlenecks');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadProductivity = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { start, end, label } = periodRange(new Date(pickedDate), period);
      setRangeLabel(label);
      const [allSteps, refs] = await Promise.all([
        rows(
          Dl_casestepsService.getAll({
            // See the matching comment in Dashboard.tsx — Technician
            // Productivity only aggregates these fields per step.
            select: [
              'dl_casestepid',
              '_dl_assignedtechnician_value',
              'dl_stepstatus',
              'dl_finishedat',
              'createdon',
            ],
            maxPageSize: MAX_PAGE,
          }),
        ),
        loadRefs(['technicians']),
      ]);
      const startMs = new Date(start).getTime();
      const endMs = new Date(end).getTime();
      const done = allSteps.filter(
        (s) =>
          s.dl_stepstatus === STEP_STATUS.Done &&
          s.dl_finishedat != null &&
          new Date(s.dl_finishedat).getTime() >= startMs &&
          new Date(s.dl_finishedat).getTime() <= endMs,
      );
      const all = allSteps.filter(
        (s) =>
          s._dl_assignedtechnician_value != null &&
          s.createdon != null &&
          new Date(s.createdon).getTime() >= startMs &&
          new Date(s.createdon).getTime() <= endMs,
      );

      const totalMap = new Map<string, { name: string; total: number }>();
      for (const s of all) {
        const id = s._dl_assignedtechnician_value;
        if (!id) continue;
        const name = technicianName(refs, id);
        const cur = totalMap.get(id) ?? { name, total: 0 };
        cur.total += 1;
        totalMap.set(id, cur);
      }

      const stats = new Map<string, { name: string; count: number; days: Set<string> }>();
      for (const s of done) {
        const id = s._dl_assignedtechnician_value;
        if (!id) continue;
        const name = technicianName(refs, id);
        if (name === 'Unassigned') continue;
        const cur = stats.get(id) ?? { name, count: 0, days: new Set<string>() };
        cur.count += 1;
        if (s.dl_finishedat) cur.days.add(s.dl_finishedat.split('T')[0]);
        stats.set(id, cur);
      }

      const rowsOut: TechRow[] = [...stats.entries()]
        .map(([id, t]) => {
          const days = t.days.size || 1;
          // a tech can't have completed more than they were assigned
          const total = Math.max(totalMap.get(id)?.total ?? 0, t.count);
          const eff = total > 0 ? Math.min(100, Math.round((t.count / total) * 100)) : 0;
          return {
            name: t.name,
            count: t.count,
            totalAssigned: total,
            workDays: days,
            avg: (t.count / days).toFixed(1),
            efficiency: eff,
          };
        })
        .sort((a, b) => b.count - a.count);
      setTechRows(rowsOut);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load productivity');
    } finally {
      setLoading(false);
    }
  }, [pickedDate, period]);

  useEffect(() => {
    if (tab === 'bottlenecks') void loadBottlenecks();
    else if (tab === 'productivity') void loadProductivity();
    else void loadRemakes();
  }, [tab, loadBottlenecks, loadProductivity, loadRemakes]);

  const techOptions = useMemo(
    () =>
      [...new Set(bottlenecks.map((b) => b.tech))].filter((t) => t !== 'Unassigned').sort(),
    [bottlenecks],
  );

  const filteredBottlenecks = useMemo(
    () =>
      bottlenecks.filter((b) => {
        if (issueFilter === 'exceeding' && b.isHold) return false;
        if (issueFilter === 'delayed' && !b.isHold) return false;
        if (techFilter !== 'all' && b.tech !== techFilter) return false;
        return true;
      }),
    [bottlenecks, issueFilter, techFilter],
  );

  // "Exceeding Benchmark" = TAT breach that is NOT delay-flagged — matches its filter chip
  const exceedingCount = bottlenecks.filter((b) => !b.isHold).length;
  const delayedCount = bottlenecks.filter((b) => b.isHold).length;
  const totalCompleted = techRows.reduce((n, t) => n + t.count, 0);
  const topPerformer = techRows[0]?.name ?? '-';

  const filteredRemakes = useMemo(() => {
    const q = remakeSearch.trim().toLowerCase();
    if (!q) return remakeRows;
    return remakeRows.filter((r) =>
      [r.caseNum, r.patient, r.doctor, r.service, r.subSpeciality, r.reason]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [remakeRows, remakeSearch]);
  const activeRemakeCount = remakeRows.filter((r) => r.status === 'Remake').length;
  const failRemakeCount = remakeRows.filter((r) => r.status === 'Fail Remake').length;
  const missingReasonCount = remakeRows.filter((r) => !r.reason).length;
  const topReason = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of remakeRows) {
      if (!r.reason) continue;
      counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
    }
    let best = '-';
    let bestN = 0;
    for (const [reason, n] of counts) {
      if (n > bestN) {
        best = reason;
        bestN = n;
      }
    }
    return best;
  }, [remakeRows]);

  // a remake gets a new Case ID, so the ID can't link a case to its remake —
  // group by patient name instead, which stays the same across the remake.
  // rows with no resolvable patient name must NOT share one fallback bucket —
  // that collapses every unrelated case into a single giant "group", which
  // defeats pagination entirely (one huge group still counts as one page)
  const groupedRemakes = useMemo(() => {
    const groups = new Map<string, { key: string; patient: string; rows: RemakeRow[] }>();
    for (const r of filteredRemakes) {
      const named = r.patient && r.patient !== 'N/A' && r.patient !== 'Unknown Patient';
      const key = named ? `name:${r.patient.trim().toLowerCase()}` : `case:${r.caseNum}`;
      if (!groups.has(key)) groups.set(key, { key, patient: r.patient || r.caseNum, rows: [] });
      groups.get(key)!.rows.push(r);
    }
    return [...groups.values()];
  }, [filteredRemakes]);

  // ---- pagination (15 rows / page) ----
  const PER_PAGE = 15;
  const [bnPage, setBnPage] = useState(1);
  const [prPage, setPrPage] = useState(1);
  const [rmPage, setRmPage] = useState(1);
  useEffect(() => {
    setBnPage(1);
  }, [issueFilter, techFilter, bottlenecks]);
  useEffect(() => {
    setPrPage(1);
  }, [techRows]);
  useEffect(() => {
    setRmPage(1);
  }, [remakeSearch, remakeRows]);
  const bnTotalPages = Math.max(1, Math.ceil(filteredBottlenecks.length / PER_PAGE));
  const bnSafe = Math.min(bnPage, bnTotalPages);
  const bnStart = (bnSafe - 1) * PER_PAGE;
  const bnPageRows = filteredBottlenecks.slice(bnStart, bnStart + PER_PAGE);
  const prTotalPages = Math.max(1, Math.ceil(techRows.length / PER_PAGE));
  const prSafe = Math.min(prPage, prTotalPages);
  const prStart = (prSafe - 1) * PER_PAGE;
  const prPageRows = techRows.slice(prStart, prStart + PER_PAGE);
  // paginate so at most PER_PAGE visible rows (including group header rows)
  // show per page, without ever splitting a patient's group across pages
  const remakePages = useMemo(() => {
    const pages: (typeof groupedRemakes)[] = [];
    let current: typeof groupedRemakes = [];
    let count = 0;
    for (const g of groupedRemakes) {
      const rowsForGroup = g.rows.length + (g.rows.length > 1 ? 1 : 0);
      if (current.length > 0 && count + rowsForGroup > PER_PAGE) {
        pages.push(current);
        current = [];
        count = 0;
      }
      current.push(g);
      count += rowsForGroup;
    }
    if (current.length > 0) pages.push(current);
    return pages.length > 0 ? pages : [[]];
  }, [groupedRemakes]);
  const rmTotalPages = remakePages.length;
  const rmSafe = Math.min(rmPage, rmTotalPages);
  const rmPageGroups = remakePages[rmSafe - 1] ?? [];

  return (
    <div className="perf">
      <header className="perf-topbar">
        <div className="dl-brand">
          <div className="dl-brand-icon">
            <i className="fa-solid fa-crown" />
          </div>
          <div className="dl-brand-name">Performance</div>
        </div>
        <span className="perf-topbar-sub">Clinical production intelligence</span>
      </header>

      <div className="perf-wrap">
        <div className="perf-tabs">
          <button
            type="button"
            className={`perf-tab${tab === 'bottlenecks' ? ' active' : ''}`}
            onClick={() => setTab('bottlenecks')}
          >
            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> Bottleneck Registry
          </button>
          <button
            type="button"
            className={`perf-tab${tab === 'productivity' ? ' active' : ''}`}
            onClick={() => setTab('productivity')}
          >
            <i className="fa-solid fa-gauge-high" aria-hidden="true" /> Technician Productivity
          </button>
          <button
            type="button"
            className={`perf-tab${tab === 'remakes' ? ' active' : ''}`}
            onClick={() => setTab('remakes')}
          >
            <i className="fa-solid fa-rotate-left" aria-hidden="true" /> Remake Report
          </button>
        </div>

        {tab === 'bottlenecks' && (
          <>
            <div className="perf-stats">
              <Stat label="Exceeding Benchmark" value={exceedingCount} tone="danger" />
              <Stat label="Delayed / On Hold" value={delayedCount} tone="warning" />
              <Stat label="Technicians Involved" value={techOptions.length} tone="neutral" />
            </div>

            <div className="perf-section">
              <div className="perf-section-head">
                <h2>Live Issue Log</h2>
                <div className="perf-controls">
                  <Select
                    className="perf-select"
                    ariaLabel="Filter by technician"
                    value={techFilter}
                    onChange={setTechFilter}
                    options={[
                      { value: 'all', label: '-- All Technicians --' },
                      ...techOptions.map((t) => ({ value: t, label: t })),
                    ]}
                  />
                  <div className="perf-pills" role="group" aria-label="Filter by issue type">
                    {(['all', 'exceeding', 'delayed'] as IssueFilter[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        aria-pressed={issueFilter === f}
                        className={`perf-pill${issueFilter === f ? ' active' : ''}`}
                        onClick={() => setIssueFilter(f)}
                      >
                        {f === 'all' ? 'All Issues' : f === 'exceeding' ? 'Exceeding Benchmark' : 'Delayed'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="perf-btn"
                    onClick={() =>
                      exportExcel(
                        `Bottleneck_Registry_${new Date().toISOString().slice(0, 10)}.xls`,
                        'Bottleneck Registry',
                        ['Case', 'Patient', 'Production Step', 'Technician', 'Delayed', 'Delay Reason'],
                        filteredBottlenecks.map((b) => [
                          b.caseNum,
                          b.patient,
                          b.step,
                          b.tech,
                          b.isHold ? 'Yes' : 'No',
                          b.reason,
                        ]),
                      )
                    }
                  >
                    <i className="fa-solid fa-file-excel" /> Export Excel
                  </button>
                </div>
              </div>

              <div className="perf-table-wrap">
                <table className="perf-table">
                  <thead>
                    <tr>
                      <th>Case / Patient</th>
                      <th>Production Step</th>
                      <th>Technician</th>
                      <th>System Status</th>
                      <th>Delay Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading && <TableSkeleton rows={6} cols={5} />}
                    {!loading && error && (
                      <tr>
                        <td colSpan={5} style={{ padding: 0 }}>
                          <ErrorState message={error} onRetry={() => void loadBottlenecks()} />
                        </td>
                      </tr>
                    )}
                    {!loading && !error && filteredBottlenecks.length === 0 && (
                      <tr>
                        <td colSpan={5} className="perf-empty-cell">
                          <div className="dl-empty">
                            <i className="fa-solid fa-circle-check" aria-hidden="true" />
                            <h3>Registry clear</h3>
                            <p>No bottlenecks identified for the current filters.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                    {!loading &&
                      bnPageRows.map((b, i) => (
                        <tr key={bnStart + i} className="perf-rowcard">
                          <td className="perf-c-head">
                            <span className="perf-case-pill">Case {b.caseNum}</span>
                            <span className="perf-patient">{b.patient}</span>
                          </td>
                          <td className="perf-step" data-label="Production Step">
                            {b.step}
                          </td>
                          <td data-label="Technician">
                            <div className="perf-tech">
                              <div className="perf-tech-icon">{initials(b.tech)}</div>
                              {b.tech}
                            </div>
                          </td>
                          <td data-label="Status">
                            <span className="dl-badge dl-badge-danger">Exceeding Benchmark</span>
                            {b.isHold && (
                              <span className="dl-badge dl-badge-prog">Delayed</span>
                            )}
                          </td>
                          <td data-label="Delay Reason">
                            {b.isHold && b.reason ? (
                              <span className="perf-reason">{b.reason}</span>
                            ) : (
                              <span className="perf-dash">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {!loading && !error && (
                <Pager
                  page={bnSafe - 1}
                  pageCount={bnTotalPages}
                  total={filteredBottlenecks.length}
                  pageSize={PER_PAGE}
                  onPage={(p) => setBnPage(p + 1)}
                />
              )}
            </div>
          </>
        )}

        {tab === 'productivity' && (
          <>
            <div className="perf-stats">
              <Stat label="Steps Completed" value={totalCompleted} tone="success" />
              <Stat label="Active Team" value={techRows.length} tone="neutral" />
              <Stat label="Top Performer" value={topPerformer} tone="gold" small />
            </div>

            <div className="perf-section">
              <div className="perf-section-head">
                <h2>Efficiency Leaderboard</h2>
                <div className="perf-controls">
                  <input
                    type="date"
                    className="perf-select"
                    aria-label="Reference date for the productivity period"
                    value={pickedDate}
                    onChange={(e) => setPickedDate(e.target.value)}
                  />
                  <div className="perf-pills" role="group" aria-label="Period">
                    {(['daily', 'weekly'] as Period[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={period === p}
                        className={`perf-pill${period === p ? ' active' : ''}`}
                        onClick={() => setPeriod(p)}
                      >
                        {p.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="perf-btn"
                    onClick={() =>
                      exportExcel(
                        `Technician_Productivity_${period}_${new Date().toISOString().slice(0, 10)}.xls`,
                        `Technician Productivity (${rangeLabel})`,
                        ['Technician', 'Completion Rate', 'Completed', 'Assigned', 'Working Days', 'Avg / Day'],
                        techRows.map((t) => [
                          t.name,
                          `${t.efficiency}%`,
                          String(t.count),
                          String(t.totalAssigned),
                          String(t.workDays),
                          t.avg,
                        ]),
                      )
                    }
                  >
                    <i className="fa-solid fa-file-excel" /> Export Excel
                  </button>
                </div>
              </div>

              <div className="perf-table-wrap">
                <table className="perf-table">
                  <thead>
                    <tr>
                      <th>Technician</th>
                      <th>Completion Rate</th>
                      <th className="perf-center">Total Steps</th>
                      <th className="perf-center">Working Days</th>
                      <th className="perf-right">Avg / Day</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading && <TableSkeleton rows={6} cols={5} />}
                    {!loading && error && (
                      <tr>
                        <td colSpan={5} style={{ padding: 0 }}>
                          <ErrorState message={error} onRetry={() => void loadProductivity()} />
                        </td>
                      </tr>
                    )}
                    {!loading && !error && techRows.length === 0 && (
                      <tr>
                        <td colSpan={5} className="perf-empty-cell">
                          <div className="dl-empty">
                            <i className="fa-solid fa-calendar-xmark" aria-hidden="true" />
                            <h3>No records this period</h3>
                            <p>No completed production steps fall in the selected range.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                    {!loading &&
                      prPageRows.map((t) => (
                        <tr key={t.name} className="perf-rowcard">
                          <td className="perf-c-head">
                            <div className="perf-tech">
                              <div className="perf-tech-icon">{initials(t.name)}</div>
                              {t.name}
                            </div>
                          </td>
                          <td data-label="Completion Rate">
                            <div className="perf-rate-label">
                              {t.count} done / {t.totalAssigned} assigned
                            </div>
                            <div className="perf-bar">
                              <div
                                className="perf-bar-fill"
                                style={{ width: `${t.efficiency}%` }}
                              />
                            </div>
                            <div className="perf-rate-num">{t.efficiency}%</div>
                          </td>
                          <td className="perf-center" data-label="Total Steps">
                            <span className="perf-case-pill">{t.count}</span>
                          </td>
                          <td className="perf-center" data-label="Working Days">
                            {t.workDays} Days
                          </td>
                          <td className="perf-right" data-label="Avg / Day">
                            {t.avg} / Day
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {!loading && !error && (
                <Pager
                  page={prSafe - 1}
                  pageCount={prTotalPages}
                  total={techRows.length}
                  pageSize={PER_PAGE}
                  onPage={(p) => setPrPage(p + 1)}
                />
              )}
            </div>
          </>
        )}

        {tab === 'remakes' && (
          <>
            <div className="perf-stats">
              <Stat label="Active Remakes" value={activeRemakeCount} tone="warning" />
              <Stat label="Fail Remake (Closed)" value={failRemakeCount} tone="danger" />
              <Stat label="Missing a Reason" value={missingReasonCount} tone="warning" />
              <Stat label="Most Common Reason" value={topReason} tone="gold" small />
            </div>

            <div className="perf-section">
              <div className="perf-section-head">
                <h2>Remake Case Log</h2>
                <div className="perf-controls">
                  <input
                    type="search"
                    className="perf-select"
                    aria-label="Search remake cases"
                    placeholder="Search case, patient, doctor, reason..."
                    value={remakeSearch}
                    onChange={(e) => setRemakeSearch(e.target.value)}
                  />
                  <button
                    type="button"
                    className="perf-btn"
                    onClick={() =>
                      exportExcel(
                        `Remake_Report_${new Date().toISOString().slice(0, 10)}.xls`,
                        'Remake Report',
                        [
                          'Case',
                          'Patient',
                          'Status',
                          'Doctor',
                          'Service',
                          'Sub Speciality',
                          'Teeth',
                          'Remake Reason',
                          'Notes',
                          'Request Date',
                          'Due Date',
                        ],
                        filteredRemakes.map((r) => [
                          r.caseNum,
                          r.patient,
                          r.status,
                          r.doctor,
                          r.service,
                          r.subSpeciality,
                          r.teeth,
                          r.reason || 'No reason specified',
                          r.notes,
                          r.requestDate,
                          r.dueDate,
                        ]),
                      )
                    }
                  >
                    <i className="fa-solid fa-file-excel" /> Export Excel
                  </button>
                </div>
              </div>

              <div className="perf-table-wrap">
                <table className="perf-table">
                  <thead>
                    <tr>
                      <th>Case / Patient</th>
                      <th>Status</th>
                      <th>Doctor</th>
                      <th>Service / Speciality</th>
                      <th>Teeth</th>
                      <th>Remake Reason</th>
                      <th>Dates</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading && <TableSkeleton rows={6} cols={7} />}
                    {!loading && error && (
                      <tr>
                        <td colSpan={7} style={{ padding: 0 }}>
                          <ErrorState message={error} onRetry={() => void loadRemakes()} />
                        </td>
                      </tr>
                    )}
                    {!loading && !error && filteredRemakes.length === 0 && (
                      <tr>
                        <td colSpan={7} className="perf-empty-cell">
                          <div className="dl-empty">
                            <i className="fa-solid fa-circle-check" aria-hidden="true" />
                            <h3>No remake cases</h3>
                            <p>
                              {remakeSearch
                                ? 'No remake cases match your search.'
                                : 'No cases currently marked as Remake.'}
                            </p>
                          </div>
                        </td>
                      </tr>
                    )}
                    {!loading &&
                      rmPageGroups.map((g) => {
                        const isMulti = g.rows.length > 1;
                        const isCollapsed = isMulti && collapsedRemakeGroups.has(g.key);
                        return (
                          <Fragment key={g.key}>
                            {isMulti && (
                              <tr className="perf-group-head">
                                <td colSpan={7}>
                                  <button
                                    type="button"
                                    className="perf-group-toggle"
                                    aria-expanded={!isCollapsed}
                                    aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${g.patient}'s remake records`}
                                    onClick={() =>
                                      setCollapsedRemakeGroups((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(g.key)) next.delete(g.key);
                                        else next.add(g.key);
                                        return next;
                                      })
                                    }
                                  >
                                    <i
                                      className={`fa-solid fa-chevron-${isCollapsed ? 'right' : 'down'}`}
                                      aria-hidden="true"
                                    />
                                  </button>
                                  {g.patient}
                                  <span className="perf-group-count">
                                    {g.rows.length} remake records
                                  </span>
                                </td>
                              </tr>
                            )}
                            {!isCollapsed &&
                              g.rows.map((r, i) => (
                                <RemakeTableRow key={`${g.key}-${i}`} r={r} grouped={isMulti} />
                              ))}
                          </Fragment>
                        );
                      })}
                  </tbody>
                </table>
              </div>
              {!loading && !error && (
                <Pager
                  page={rmSafe - 1}
                  pageCount={rmTotalPages}
                  total={filteredRemakes.length}
                  onPage={(p) => setRmPage(p + 1)}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function RemakeTableRow({ r, grouped }: { r: RemakeRow; grouped: boolean }) {
  return (
    <tr className={`perf-rowcard${grouped ? ' perf-rowcard-sub' : ''}`}>
      <td className="perf-c-head">
        <span className="perf-case-pill">Case {r.caseNum}</span>
        {!grouped && <span className="perf-patient">{r.patient}</span>}
      </td>
      <td data-label="Status">
        <span className={`dl-badge ${r.status === 'Fail Remake' ? 'dl-badge-danger' : 'dl-badge-remake'}`}>
          {r.status}
        </span>
      </td>
      <td data-label="Doctor">{r.doctor}</td>
      <td data-label="Service / Speciality">
        {r.service}
        <div className="perf-step">{r.subSpeciality}</div>
      </td>
      <td data-label="Teeth">{r.teeth}</td>
      <td data-label="Remake Reason">
        {r.reason ? (
          <span className="perf-reason">{r.reason}</span>
        ) : (
          <span className="dl-badge dl-badge-danger">No reason specified</span>
        )}
        {r.notes && <div className="perf-step">"{r.notes}"</div>}
      </td>
      <td data-label="Dates">
        <div>Req: {r.requestDate}</div>
        <div>Due: {r.dueDate}</div>
      </td>
    </tr>
  );
}

function Stat({
  label,
  value,
  tone = 'neutral',
  small,
}: {
  label: string;
  value: string | number;
  tone?: 'danger' | 'warning' | 'success' | 'gold' | 'neutral';
  small?: boolean;
}) {
  return (
    <div className={`perf-stat is-${tone}`}>
      <span className="perf-stat-label">{label}</span>
      <span className={`perf-stat-value${small ? ' is-small' : ''}`}>{value}</span>
    </div>
  );
}
