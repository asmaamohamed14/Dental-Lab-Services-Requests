import { useEffect, useRef, useState } from 'react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  /** groups consecutive options under a non-selectable heading, like `<optgroup>`. */
  group?: string;
}

/**
 * Custom-styled dropdown that replaces a native `<select>`. Mobile browsers
 * render a native select's OPEN option list as an OS-chrome popup that CSS
 * cannot restyle at all — only the closed box is themeable. This renders its
 * own options panel instead, so it looks and behaves the same as the rest of
 * the app on every device. Drop-in shape: string `value` + `onChange(value)`,
 * same as `DateTimeInput` above.
 */
export function Select({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  className = 'dl-select',
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onDocKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onDocKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onDocKey);
    };
  }, [open]);

  const selected = options.find((o) => o.value === value);

  return (
    <div className="dl-dropdown" ref={wrapRef}>
      <button
        type="button"
        className={`${className}${open ? ' is-open' : ''}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
      >
        {selected?.label || placeholder || ''}
      </button>
      {open && (
        <ul className="dl-dropdown-panel" role="listbox">
          {options.map((o, i) => (
            <li key={o.value} role="presentation">
              {o.group && o.group !== options[i - 1]?.group && (
                <div className="dl-dropdown-group" role="presentation">
                  {o.group}
                </div>
              )}
              <div role="option" aria-selected={o.value === value}>
                <button
                  type="button"
                  className={`dl-dropdown-option${o.value === value ? ' selected' : ''}${
                    o.group ? ' in-group' : ''
                  }`}
                  disabled={o.disabled}
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                >
                  {o.label}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function parseYMD(s: string | undefined): Date | null {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}
function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function fmtDisplayDate(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
}

/**
 * Date-only picker that still reads/writes the `YYYY-MM-DDTHH:mm` format
 * `<input type="datetime-local">` uses, so it's a drop-in replacement
 * wherever the app only cares about the day, not the time of day. Any
 * existing time portion in `value` is preserved on save (defaults to
 * midnight for a brand new value) — the picker itself just doesn't show it.
 *
 * Renders its own calendar panel instead of `<input type="date">` — mobile
 * browsers show that input's picker as an OS-chrome popup that CSS cannot
 * restyle, so (like `Select` above) this replaces it with one styled to
 * match the rest of the app.
 */
export function DateTimeInput({
  value,
  onChange,
  disabled,
  min,
  max,
  className = 'dl-input',
}: {
  /** `YYYY-MM-DDTHH:mm` (the same format `<input type="datetime-local">` uses), or ''. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** `YYYY-MM-DDTHH:mm` lower bound; only the date portion is enforced. */
  min?: string;
  /** `YYYY-MM-DDTHH:mm` upper bound; only the date portion is enforced. */
  max?: string;
  className?: string;
}) {
  const [datePart, timePart] = value ? value.split('T') : ['', ''];
  const selected = parseYMD(datePart);
  const minDate = parseYMD(min?.split('T')[0]);
  const maxDate = parseYMD(max?.split('T')[0]);

  const [open, setOpen] = useState(false);
  const [viewDate, setViewDate] = useState(() => selected ?? new Date());
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) setViewDate(selected ?? new Date());
    // only re-sync when the panel opens, not on every keystroke elsewhere
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDocDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onDocKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onDocKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onDocKey);
    };
  }, [open]);

  function isDisabledDay(d: Date) {
    if (minDate && d < minDate) return true;
    if (maxDate && d > maxDate) return true;
    return false;
  }

  function commit(d: Date | null) {
    if (!d || isDisabledDay(d)) {
      onChange('');
      setOpen(false);
      return;
    }
    onChange(`${toYMD(d)}T${timePart || '00:00'}`);
    setOpen(false);
  }

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();
  const cells: { date: Date; inMonth: boolean }[] = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ date: new Date(year, month - 1, daysInPrevMonth - firstWeekday + 1 + i), inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) cells.push({ date: new Date(year, month, d), inMonth: true });
  for (let d = 1; cells.length < 42; d++) cells.push({ date: new Date(year, month + 1, d), inMonth: false });

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthLabel = viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="dl-datepicker" ref={wrapRef}>
      <button
        type="button"
        className={`${className} dl-datepicker-trigger${open ? ' is-open' : ''}`}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {selected ? (
          <span className="dl-datepicker-value">{fmtDisplayDate(selected)}</span>
        ) : (
          <span className="dl-datepicker-placeholder">mm/dd/yyyy</span>
        )}
        <i className="fa-solid fa-calendar-days" aria-hidden="true" />
      </button>
      {open && !disabled && (
        <div className="dl-datepicker-panel" role="dialog" aria-label="Choose date">
          <div className="dl-datepicker-head">
            <button
              type="button"
              className="dl-datepicker-nav"
              aria-label="Previous month"
              onClick={() => setViewDate(new Date(year, month - 1, 1))}
            >
              <i className="fa-solid fa-chevron-left" aria-hidden="true" />
            </button>
            <span className="dl-datepicker-month">{monthLabel}</span>
            <button
              type="button"
              className="dl-datepicker-nav"
              aria-label="Next month"
              onClick={() => setViewDate(new Date(year, month + 1, 1))}
            >
              <i className="fa-solid fa-chevron-right" aria-hidden="true" />
            </button>
          </div>
          <div className="dl-datepicker-weekdays">
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="dl-datepicker-grid">
            {cells.map(({ date, inMonth }, i) => {
              const dis = isDisabledDay(date);
              const isSelected = !!selected && toYMD(date) === toYMD(selected);
              const isToday = toYMD(date) === toYMD(today);
              return (
                <button
                  key={i}
                  type="button"
                  className={`dl-datepicker-day${inMonth ? '' : ' is-out'}${
                    isSelected ? ' is-selected' : ''
                  }${isToday ? ' is-today' : ''}`}
                  disabled={dis}
                  onClick={() => commit(date)}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
          <div className="dl-datepicker-foot">
            <button type="button" className="dl-datepicker-link" onClick={() => commit(null)}>
              Clear
            </button>
            <button
              type="button"
              className="dl-datepicker-link"
              disabled={isDisabledDay(today)}
              onClick={() => commit(today)}
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A single shimmer block. */
export function Skeleton({
  w = '100%',
  h = 14,
  r = 6,
  style,
}: {
  w?: number | string;
  h?: number | string;
  r?: number | string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      className="dl-skel"
      aria-hidden="true"
      style={{ display: 'block', width: w, height: h, borderRadius: r, ...style }}
    />
  );
}

/** Placeholder cards while a list loads. */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="dl-skel-list" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="dl-skel-card">
          <div className="dl-skel-row">
            <Skeleton w="55%" h={13} />
            <Skeleton w={48} h={11} />
          </div>
          <Skeleton w="40%" h={11} />
          <Skeleton w="85%" h={11} />
        </div>
      ))}
    </div>
  );
}

/** Placeholder rows while a table loads. */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r} aria-hidden="true">
          {Array.from({ length: cols }).map((_, c) => (
            <td key={c}>
              <Skeleton w={c === 0 ? '70%' : `${50 + ((r + c) % 4) * 12}%`} h={12} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/**
 * Shared client-side pagination control — same look on every page (list rails and
 * table footers). `page` is 0-based. Pass `pageSize` to show the "1–15 of 54" range;
 * omit it to show just the total count.
 */
export function Pager({
  page,
  pageCount,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize?: number;
  onPage: (p: number) => void;
}) {
  if (pageCount <= 1) return null;
  const from = total === 0 ? 0 : page * (pageSize ?? 0) + 1;
  const to = pageSize ? Math.min((page + 1) * pageSize, total) : total;
  return (
    <div className="dl-pager">
      <span className="dl-pager-summary">
        {pageSize != null && (
          <>
            Showing <strong>{from}–{to}</strong> of {total}
            <span className="dl-pager-sep">·</span>
          </>
        )}
        Page <strong>{page + 1}</strong> / {pageCount}
      </span>
      <div className="dl-pager-btns">
        <button
          type="button"
          className="dl-btn dl-btn-ghost dl-pager-btn"
          disabled={page <= 0}
          onClick={() => onPage(page - 1)}
        >
          <i className="fa-solid fa-chevron-left" aria-hidden="true" /> Prev
        </button>
        <button
          type="button"
          className="dl-btn dl-btn-ghost dl-pager-btn"
          disabled={page >= pageCount - 1}
          onClick={() => onPage(page + 1)}
        >
          Next <i className="fa-solid fa-chevron-right" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Consistent error panel with a retry affordance. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="dl-error-state" role="alert">
      <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
      <p className="dl-error-title">Couldn't load this data</p>
      <p className="dl-error-msg">{message}</p>
      {onRetry && (
        <button type="button" className="dl-btn dl-btn-ghost" onClick={onRetry}>
          <i className="fa-solid fa-rotate-right" aria-hidden="true" /> Try again
        </button>
      )}
    </div>
  );
}
