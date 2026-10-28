import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { getContext } from '@microsoft/power-apps/app';
import './App.css';
import { createDataverseClient } from 'pulse-shared-navigation';
import { MicrosoftDataverseService } from './generated/services/MicrosoftDataverseService';
import { resolveCurrentUserRoleNames } from './lib/roles';

const POWER_APP_ID = '5db3b879-1e28-4125-87ae-b11f1f3f23b4';

// Each page is its own lazy-loaded chunk — previously all five pages (and
// everything they import) were bundled into one chunk downloaded before the
// app could render anything at all, even though a user only ever looks at
// one page at a time. Loading only the active page's code is the single
// biggest lever on initial load time.
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const ProductionHub = lazy(() => import('./pages/ProductionHub').then((m) => ({ default: m.ProductionHub })));
const PouringStation = lazy(() => import('./pages/PouringStation').then((m) => ({ default: m.PouringStation })));
const RemakeApprovals = lazy(() => import('./pages/RemakeApprovals').then((m) => ({ default: m.RemakeApprovals })));
const Performance = lazy(() => import('./pages/Performance').then((m) => ({ default: m.Performance })));

// `PulseNavigation` (the "Pulse Apps" cross-app launcher) fetches its modules,
// apps, permissions, and favorites from a THIRD, separate Dataverse
// environment (the shared Pulse hub) the instant it mounts — unconditionally,
// regardless of whether its drawer is ever opened (see
// `usePulseNavigation`'s `useEffect(() => { load(); }, [load])` in
// `pulse-shared-navigation`). Because it was rendered unconditionally here, every
// single page load of this app was *also* paying for that entire unrelated
// fetch in the background — invisible in this app's own network code, and
// against a Dataverse environment this app otherwise has nothing to do with.
// Lazy-loading it, and only mounting it once the user actually clicks
// "Pulse Apps", defers both that JS chunk and that whole fetch until it's
// actually wanted.
const PulseNavigation = lazy(() =>
  import('pulse-shared-navigation').then((m) => ({ default: m.PulseNavigation })),
);

type PageId = 'dashboard' | 'production' | 'pouring' | 'remake' | 'performance';

const NAV: Array<{ id: PageId; label: string; icon: string }> = [
  { id: 'dashboard', label: 'Active Requests', icon: 'fa-table-list' },
  { id: 'pouring', label: 'Pouring Station', icon: 'fa-flask-vial' },
  { id: 'production', label: 'Production Hub', icon: 'fa-tooth' },
  { id: 'remake', label: 'Remake Approvals', icon: 'fa-rotate-left' },
  { id: 'performance', label: 'Performance', icon: 'fa-crown' },
];

const ALL_PAGES: PageId[] = ['dashboard', 'pouring', 'production', 'remake', 'performance'];

// Security-role security roles are named "Dental Lab Request-<Role>" in
// Dataverse — matched by keyword (after stripping that prefix and any
// punctuation) rather than an exact string, so this keeps working if the
// prefix or casing changes. A user can hold more than one role; the pages
// they get are the UNION across all of them (Dataverse's own privilege model
// is additive the same way). Checked most-specific first since "dentist" is
// a substring of "senior dentist".
const PAGE_ACCESS_BY_ROLE_KEYWORD: Array<{ keyword: string; pages: PageId[] }> = [
  { keyword: 'systemcustomizer', pages: ALL_PAGES },
  { keyword: 'admin', pages: ALL_PAGES },
  { keyword: 'manager', pages: ALL_PAGES },
  { keyword: 'readall', pages: ALL_PAGES },
  { keyword: 'seniordentist', pages: ['dashboard'] },
  { keyword: 'dentist', pages: ['dashboard'] },
  { keyword: 'advisor', pages: ['dashboard', 'remake'] },
  { keyword: 'labsupervisor', pages: ['dashboard', 'pouring', 'production'] },
  { keyword: 'pxteam', pages: ['dashboard'] },
  { keyword: 'labcoordinator', pages: ['pouring', 'production'] },
  { keyword: 'labtechnician', pages: ['pouring', 'production'] },
  { keyword: 'pouringworker', pages: ['pouring'] },
];

// Only roles that actually belong to this app's own role set affect its
// access control — a user can simultaneously hold roles from other apps in
// the same tenant (e.g. "Pulse Admin", "HomeCare-Nurse"), and those must NOT
// grant this app's pages just because they happen to contain a matched
// keyword like "admin". Dataverse's own built-in "System Administrator" and
// "System Customizer" roles are the deliberate exceptions — checked for an
// exact match, not a loose keyword, so nothing else slips in through them.
const APP_ROLE_PREFIX = 'dentallabrequest';

function isSystemAdministrator(name: string): boolean {
  const key = name.toLowerCase().replace(/[^a-z]/g, '');
  return key === 'systemadministrator' || key === 'systemcustomizer';
}

function pagesForRoleName(name: string): PageId[] {
  if (isSystemAdministrator(name)) return ALL_PAGES;
  const key = name.toLowerCase().replace(/[^a-z]/g, '');
  if (!key.startsWith(APP_ROLE_PREFIX)) return [];
  const suffix = key.slice(APP_ROLE_PREFIX.length);
  const hit = PAGE_ACCESS_BY_ROLE_KEYWORD.find((r) => suffix.includes(r.keyword));
  return hit?.pages ?? [];
}

function App() {
  const [page, setPage] = useState<PageId>('dashboard');
  const [pulseOpen, setPulseOpen] = useState(false);
  // Mount <PulseNavigation> only once the user has actually opened it at
  // least once — not on every app load — and keep it mounted afterward so
  // reopening it doesn't re-fetch or lose its close animation.
  const [pulseMounted, setPulseMounted] = useState(false);
  const pulseClient = useMemo(() => createDataverseClient(MicrosoftDataverseService), []);
  // deep-link support: a launch URL like .../play/...?page=remake&approvalId=<guid>
  // (used by the advisor-notification email) opens straight to that record instead
  // of always landing on Active Requests
  const [deepLinkApprovalId, setDeepLinkApprovalId] = useState<string | undefined>(undefined);
  // `null` = not resolved yet (or resolution failed/returned no known role) —
  // treated as unrestricted so a Role-table read problem never locks everyone
  // out of the whole app (see lib/roles.ts resolveCurrentUserRoleNames).
  const [allowedPages, setAllowedPages] = useState<PageId[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const roleNames = await resolveCurrentUserRoleNames();
      if (cancelled || roleNames.length === 0) return;
      const union = new Set<PageId>();
      for (const name of roleNames) {
        for (const p of pagesForRoleName(name)) union.add(p);
      }
      if (union.size > 0) {
        setAllowedPages([...union]);
      } else {
        console.warn(
          '[app] Resolved role name(s) did not match any known keyword — nothing restricted:',
          roleNames,
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // if the page the user's on (default, or from a deep link) turns out not to
  // be one their role allows, bounce to the first page that is
  useEffect(() => {
    if (!allowedPages) return;
    setPage((p) => (allowedPages.includes(p) ? p : allowedPages[0]));
  }, [allowedPages]);

  const visibleNav = allowedPages ? NAV.filter((item) => allowedPages.includes(item.id)) : NAV;

  useEffect(() => {
    // Read launch params from whichever source the host actually populates —
    // ctx.app.queryParams is the documented SDK API, but on the live hosted
    // app (unlike local dev) arbitrary custom keys haven't reliably shown up
    // there, so also fall back to the raw URL (query string, then hash, since
    // some hosts rewrite the visible address to a #/-prefixed route).
    function paramsFromLocation(): Record<string, string> {
      const out: Record<string, string> = {};
      const collect = (search: string) => {
        new URLSearchParams(search).forEach((v, k) => {
          if (!(k in out)) out[k] = v;
        });
      };
      collect(window.location.search);
      const hashQuery = window.location.hash.includes('?')
        ? window.location.hash.slice(window.location.hash.indexOf('?'))
        : '';
      if (hashQuery) collect(hashQuery);
      return out;
    }

    function applyParams(params: Record<string, string>) {
      const targetPage = params.page;
      if (targetPage && NAV.some((n) => n.id === targetPage)) {
        setPage(targetPage as PageId);
      }
      if (params.approvalId) {
        setDeepLinkApprovalId(params.approvalId);
      }
    }

    // Apply whatever's on the visible URL immediately (works even if
    // getContext() never resolves or doesn't carry custom params).
    applyParams(paramsFromLocation());

    let cancelled = false;
    void (async () => {
      try {
        const ctx = await getContext();
        if (cancelled) return;
        applyParams(ctx.app.queryParams ?? {});
      } catch {
        /* no SDK context (e.g. opened outside the Power Apps host) — the
           direct URL read above already covered the common case */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="dl-shell">
      <aside className="dl-sidebar">
        <div className="dl-sidebar-brand">
          <div className="dl-brand-icon">
            <i className="fa-solid fa-tooth" />
          </div>
          <div>
            <div className="dl-brand-name">DentalLab Pro</div>
            <div className="dl-sidebar-sub">Clinical Production</div>
          </div>
        </div>
        <nav className="dl-nav" aria-label="Primary">
          {visibleNav.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-current={page === item.id ? 'page' : undefined}
              className={`dl-nav-item${page === item.id ? ' active' : ''}`}
              onClick={() => setPage(item.id)}
            >
              <i className={`fa-solid ${item.icon}`} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
          <button
            type="button"
            className="dl-nav-item dl-nav-item-pulse"
            onClick={() => {
              setPulseMounted(true);
              setPulseOpen(true);
            }}
          >
            <i className="fa-solid fa-grip" aria-hidden="true" />
            <span>Pulse Apps</span>
          </button>
        </nav>
      </aside>

      <main className="dl-page">
        <Suspense fallback={<div className="dl-page-loading" aria-label="Loading page" />}>
          {page === 'dashboard' && <Dashboard />}
          {page === 'production' && <ProductionHub />}
          {page === 'pouring' && <PouringStation />}
          {page === 'remake' && <RemakeApprovals openApprovalId={deepLinkApprovalId} />}
          {page === 'performance' && <Performance />}
        </Suspense>
      </main>

      {pulseMounted && (
        <Suspense fallback={null}>
          <PulseNavigation
            client={pulseClient}
            isOpen={pulseOpen}
            onClose={() => setPulseOpen(false)}
            powerAppId={POWER_APP_ID}
            variant="overlay"
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
