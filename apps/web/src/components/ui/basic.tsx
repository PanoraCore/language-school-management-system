import type { ReactNode } from 'react';
import { FaExclamationTriangle, FaInbox } from 'react-icons/fa';
import { enumLabel, initials } from '../../lib/format';
import { errorMessage } from '../../api/client';
import { useFileUrl } from './files';

// ─── Card ─────────────────────────────────────────────────────────────────────

export function Card({
  title,
  actions,
  footer,
  children,
  className = '',
  bodyClassName = '',
}: {
  title?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-header">
          {title && <h2 className="card-title">{title}</h2>}
          {actions && <div className="row">{actions}</div>}
        </header>
      )}
      <div className={`card-body ${bodyClassName}`}>{children}</div>
      {footer && <footer className="card-footer">{footer}</footer>}
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

// ─── Badges ───────────────────────────────────────────────────────────────────

export type Tone = 'success' | 'danger' | 'warning' | 'info' | 'navy' | 'neutral';

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge ${tone === 'neutral' ? '' : tone}`}>{children}</span>;
}

const TONES: Record<string, Tone> = {
  ACTIVE: 'success',
  PAID: 'success',
  PRESENT: 'success',
  COMPLETED: 'success',
  APPROVED: 'success',
  ACCEPTED: 'success',
  DONE: 'success',
  RETURNED: 'success',
  SCHEDULED: 'info',
  ISSUED: 'info',
  BOOKED: 'info',
  SUBMITTED: 'info',
  IN_PROGRESS: 'info',
  PENDING: 'warning',
  PARTIALLY_PAID: 'warning',
  LATE: 'warning',
  MEDIUM: 'warning',
  OVERDUE: 'danger',
  ABSENT: 'danger',
  CANCELLED: 'danger',
  REJECTED: 'danger',
  DECLINED: 'danger',
  FAILED: 'danger',
  WITHDRAWN: 'danger',
  VOID: 'danger',
  HIGH: 'danger',
};

/** Coloured pill for any status enum value. */
export function StatusBadge({ value, label }: { value: string; label?: string }) {
  return <Badge tone={TONES[value] ?? 'neutral'}>{label ?? enumLabel(value)}</Badge>;
}

// ─── States ───────────────────────────────────────────────────────────────────

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="loading-block" role="status">
      <div className="spinner" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function EmptyState({ children, icon = <FaInbox /> }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="empty">
      <div aria-hidden>{icon}</div>
      <div>{children}</div>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="empty" role="alert">
      <div aria-hidden>
        <FaExclamationTriangle />
      </div>
      <div>{errorMessage(error, 'Could not load this')}</div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 10 }} onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** Renders loading / error states for a query, or the children once data is there. */
export function QueryState<T>({
  query,
  children,
}: {
  query: { data: T | undefined; isLoading: boolean; error: unknown; refetch: () => unknown };
  children: (data: T) => ReactNode;
}) {
  if (query.isLoading) return <Spinner />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return null;
  return <>{children(query.data)}</>;
}

// ─── Form field ───────────────────────────────────────────────────────────────

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  className = '',
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={htmlFor}>
        {label}
        {required && <span className="req"> *</span>}
      </label>
      {children}
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="field-hint">{hint}</span>
      )}
    </div>
  );
}

// ─── Tabs ─────────────────────────────────────────────────────────────────────

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: ReactNode }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          className={`tab ${active === t.id ? 'active' : ''}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ─── Avatar & stats ───────────────────────────────────────────────────────────

export function Avatar({
  user,
  size = 32,
}: {
  user: { firstName: string; lastName: string; profileImageId?: string | null } | null | undefined;
  size?: number;
}) {
  const url = useFileUrl(user?.profileImageId ?? null);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {url ? <img src={url} alt="" /> : initials(user)}
    </span>
  );
}

export function PersonName({
  user,
  sub,
}: {
  user: { firstName: string; lastName: string; profileImageId?: string | null };
  sub?: ReactNode;
}) {
  return (
    <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
      <Avatar user={user} size={28} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 600 }}>
          {user.firstName} {user.lastName}
        </span>
        {sub && <span className="small muted">{sub}</span>}
      </span>
    </span>
  );
}

export function StatCard({ label, value, icon, hint }: { label: string; value: ReactNode; icon?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card">
      <div className="card-body row-between" style={{ alignItems: 'flex-start' }}>
        <div className="stat">
          <span className="stat-label">{label}</span>
          <span className="stat-value">{value}</span>
          {hint && <span className="small muted">{hint}</span>}
        </div>
        {icon && <span className="stat-icon">{icon}</span>}
      </div>
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}
