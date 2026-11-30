/**
 * Dataverse helpers shared by every page.
 *
 * The Power Apps Code App SDK generates one typed service class per table
 * (src/generated). Those services expose get / getAll / create / update / delete
 * but — unlike Xrm.WebApi in the original web resources — they do NOT support
 * $expand. Wherever the web resource relied on a nested $expand we instead:
 *   1. prefer the denormalised lookup name columns the runtime already returns
 *      (e.g. dl_doctorname, dl_casename, dl_stepname), or
 *   2. fetch the related table once and join by id on the client.
 */
import type { IOperationResult } from '@microsoft/power-apps/data';

/** Dataverse caps a page at 5000 rows; ask for the max so broad reads aren't silently truncated. */
export const MAX_PAGE = 5000;

/** Pull a readable message out of whatever the SDK put on `error`. */
export function errMessage(err: unknown): string {
  if (!err) return 'Dataverse request failed';
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  const anyErr = err as { message?: unknown; error?: { message?: unknown } };
  if (typeof anyErr.message === 'string') return anyErr.message;
  if (anyErr.error && typeof anyErr.error.message === 'string') return anyErr.error.message;
  try {
    return JSON.stringify(err);
  } catch {
    return 'Dataverse request failed';
  }
}

/** Unwrap a service result, throwing a useful error when the call failed. */
export async function rows<T>(p: Promise<IOperationResult<T[]>>): Promise<T[]> {
  const res = await p;
  if (!res.success) {
    throw new Error(errMessage(res.error));
  }
  return res.data ?? [];
}

/** Like `rows`, but never throws — returns `[]` on failure. Use for optional/lookup data. */
export async function safeRows<T>(p: Promise<IOperationResult<T[]>>): Promise<T[]> {
  try {
    return await rows(p);
  } catch {
    return [];
  }
}

export async function one<T>(p: Promise<IOperationResult<T>>): Promise<T | undefined> {
  const res = await p;
  if (!res.success) {
    throw new Error(errMessage(res.error));
  }
  return res.data;
}

/** Build a Map keyed by the given id field. */
export function indexBy<T>(list: T[], key: keyof T): Map<string, T> {
  const m = new Map<string, T>();
  for (const item of list) {
    const k = item[key] as unknown as string;
    if (k) m.set(k, item);
  }
  return m;
}

/** OData string-literal escape (single quotes doubled). */
export function odataString(value: string): string {
  return value.replace(/'/g, "''");
}

/* ---------- date helpers ---------- */

/** ISO string -> value for <input type="datetime-local"> (local wall time). */
export function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`;
}

/** datetime-local value -> ISO string for Dataverse. */
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  return new Date(v).toISOString();
}

export function nowLocalInput(): string {
  return toLocalInput(new Date().toISOString());
}

export function fmtDate(iso?: string | null): string {
  if (!iso) return 'N/A';
  return new Date(iso).toLocaleDateString();
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return 'N/A';
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Split a timestamp into a compact date + time for two-line table cells. */
export function fmtDateTimeParts(iso?: string | null): { date: string; time: string } {
  if (!iso) return { date: 'N/A', time: '' };
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
  };
}

export function initials(name: string): string {
  return (name || '')
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

/* ---------- choice constants (mirror the option sets used by the web resources) ---------- */

// dl_caserequest.dl_status — matches the live Dataverse picklist
// (src/generated/models/Dl_caserequestsModel.ts, regenerated after the
// column was last customized). "In Progress" is NOT a valid case status —
// that value only exists on dl_casesteps.dl_stepstatus (see STEP_STATUS).
export const CASE_STATUS = {
  New: 121840000,
  Remake: 121840004,
  Rejected: 121840005,
  FailRemake: 121840006,
  Done: 121840007,
} as const;

export const STEP_STATUS = {
  NotStarted: 121840000,
  InProgress: 121840001,
  Delayed: 121840002,
  Done: 121840003,
} as const;

export const POURING_STATUS = {
  Done: 121840000,
  NotDone: 121840001,
} as const;

export const ADVISOR_DECISION = {
  Approve: 121840000,
  Reject: 121840001,
} as const;

export const REMAKE_FLAG = {
  Yes: 121840000,
  No: 121840001,
} as const;

export const SHADES: Array<{ value: number; label: string }> = [
  'A1', 'A2', 'A3', 'A3.5', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D2', 'D3', 'D4',
  'BL1', 'BL2', 'BL3', 'BL4',
].map((label, i) => ({ value: 121840000 + i, label }));

/** FDI tooth numbers in option-set order (choice value = 121840000 + index). */
export const FDI_ORDER = [
  11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27, 28,
  31, 32, 33, 34, 35, 36, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48,
];

export function teethToChoiceValues(teeth: Iterable<string | number>): number[] {
  const out: number[] = [];
  for (const t of teeth) {
    const idx = FDI_ORDER.indexOf(Number(t));
    if (idx !== -1) out.push(121840000 + idx);
  }
  return out.sort((a, b) => a - b);
}

export function choiceValuesToTeeth(values: Array<string | number> | undefined): string[] {
  if (!values) return [];
  return values
    .map((v) => {
      const idx = Number(v) - 121840000;
      return FDI_ORDER[idx] != null ? String(FDI_ORDER[idx]) : null;
    })
    .filter((x): x is string => x != null);
}
