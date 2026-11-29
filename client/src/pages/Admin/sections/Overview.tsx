import { useState } from 'react';
import { ArrowRight, BadgeCheck, CalendarX2, CircleCheck, RotateCcw, UserX } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { rupees } from '../../../utils/money';
import type { AdminOverview } from '../adminTypes';
import { plural } from '../adminUtils';
import { useAdmin, type Section } from '../parts';
import styles from '../Admin.module.css';

/** The admin home: what needs doing, today, the last 30 days, and all-time totals. */
export default function Overview({ data, error, onRetry }: { data: AdminOverview | null; error: string; onRetry: () => void }) {
  const { go, isSuper } = useAdmin();
  if (!data) {
    return error
      ? <div className={styles.card}><div className={styles.inlineError} role="alert">{error} <button type="button" onClick={onRetry}>Try again</button></div></div>
      : <div className={styles.card}><p className={styles.emptyRow}>Loading the overview…</p></div>;
  }
  const { attention, today, trend, totals } = data;
  const todo: { count: number; icon: LucideIcon; title: string; text: string; section: Section; status: string; superOnly?: boolean }[] = [
    { count: attention.ownerRequests, icon: BadgeCheck, title: 'Owner requests waiting', text: 'Review and approve new venue owners.', section: 'requests', status: 'PENDING', superOnly: true },
    { count: attention.refundsNeedingHelp, icon: RotateCcw, title: 'Refunds need help', text: 'Razorpay could not finish these refunds.', section: 'payments', status: 'REFUND_ATTENTION' },
    { count: attention.venuesWithoutSlots, icon: CalendarX2, title: 'Venues with no slots', text: 'Open venues players can’t book yet.', section: 'venues', status: 'NO_SLOTS' },
    { count: attention.suspendedAccounts, icon: UserX, title: 'Suspended accounts', text: 'Accounts that can’t sign in right now.', section: 'people', status: 'inactive' },
  ];
  const visible = todo.filter((t) => !t.superOnly || isSuper);
  const open = visible.filter((t) => t.count > 0);

  return (
    <div className={styles.stack}>
      <section aria-labelledby="todo-title">
        <h2 id="todo-title" className={styles.sectionLabel}>Needs attention</h2>
        {open.length === 0 ? (
          <div className={`${styles.card} ${styles.allClear}`}><CircleCheck size={20} /> Nothing needs you right now.</div>
        ) : (
          <div className={styles.todoGrid}>
            {open.map(({ count, icon: Icon, title, text, section, status }) => (
              <button key={title} type="button" className={styles.todo} onClick={() => go(section, status)}>
                <span className={styles.todoIcon}><Icon size={18} /></span>
                <span className={styles.todoCount}>{count.toLocaleString('en-IN')}</span>
                <span className={styles.todoTitle}>{title}</span>
                <span className={styles.todoText}>{text}</span>
                <span className={styles.todoGo}>Open <ArrowRight size={14} /></span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="today-title">
        <h2 id="today-title" className={styles.sectionLabel}>Today</h2>
        <div className={styles.kpis}>
          <Kpi label="Games today" value={today.games.toLocaleString('en-IN')} hint={`${rupees(today.gameValue)} in bookings`} hero />
          <Kpi label="Bookings made today" value={today.bookingsMade.toLocaleString('en-IN')} hint="Confirmed, for any day" />
          <Kpi label="New players today" value={today.newPlayers.toLocaleString('en-IN')} hint={`${plural(totals.players, 'player')} in all`} />
          <Kpi label="Platform fees (30 days)" value={rupees(totals.platformFees30Days)} hint="From online payments" />
        </div>
      </section>

      <TrendChart trend={trend} />

      <section aria-labelledby="totals-title">
        <h2 id="totals-title" className={styles.sectionLabel}>All time</h2>
        <div className={styles.totals}>
          <Total label="Venues" value={`${totals.activeVenues} open`} hint={`of ${totals.venues}`} onClick={() => go('venues', '')} />
          <Total label="Owners" value={totals.owners.toLocaleString('en-IN')} onClick={() => go('people', '')} />
          <Total label="Players" value={totals.players.toLocaleString('en-IN')} onClick={() => go('people', '')} />
          <Total label="Confirmed bookings" value={totals.bookings.toLocaleString('en-IN')} hint={rupees(totals.bookingValue)} onClick={() => go('bookings', 'CONFIRMED')} />
          <Total label="Online payments" value={rupees(totals.onlinePayments)} hint={`${rupees(totals.platformFees)} platform fees`} onClick={() => go('payments', 'SUCCESS')} />
          <Total label="Refunded" value={rupees(totals.refundedAmount)} hint={plural(totals.refunds, 'refund')} onClick={() => go('payments', 'REFUNDS')} />
        </div>
      </section>
    </div>
  );
}

const Kpi = ({ label, value, hint, hero }: { label: string; value: string; hint: string; hero?: boolean }) => (
  <div className={`${styles.kpi} ${hero ? styles.kpiHero : ''}`}>
    <span className={styles.kpiLabel}>{label}</span>
    <span className={styles.kpiValue}>{value}</span>
    <span className={styles.kpiHint}>{hint}</span>
  </div>
);

const Total = ({ label, value, hint, onClick }: { label: string; value: string; hint?: string; onClick: () => void }) => (
  <button type="button" className={styles.total} onClick={onClick}>
    <span>{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}
  </button>
);

const W = 1100;
const H = 240;
const PAD = { top: 12, right: 8, bottom: 26, left: 44 };

/** Confirmed bookings per day (by the day they were made), one bar per day; bookings or their value. */
function TrendChart({ trend }: { trend: AdminOverview['trend'] }) {
  const [measure, setMeasure] = useState<'bookings' | 'amount'>('bookings');
  const [hover, setHover] = useState<number | null>(null);
  const values = trend.map((d) => (measure === 'bookings' ? d.bookings : d.amount));
  const max = Math.max(1, ...values);
  const step = measure === 'bookings' ? Math.max(1, niceStep(max)) : niceStep(max); // whole bookings only
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / trend.length;
  const barW = Math.max(4, slot - 4);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const show = (v: number) => (measure === 'bookings' ? v.toLocaleString('en-IN') : rupees(v));
  const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const total = values.reduce((a, b) => a + b, 0);
  const hovered = hover === null ? null : trend[hover];

  return (
    <section className={styles.card} aria-labelledby="trend-title">
      <div className={styles.panelTitle}>
        <div>
          <h3 id="trend-title">Last 30 days</h3>
          <p className={styles.muted}>Confirmed bookings by the day they were made · {measure === 'bookings' ? plural(total, 'booking') : rupees(total)} in all</p>
        </div>
        <div className={styles.segment} role="tablist" aria-label="Show">
          <button type="button" role="tab" aria-selected={measure === 'bookings'} onClick={() => setMeasure('bookings')}>Bookings</button>
          <button type="button" role="tab" aria-selected={measure === 'amount'} onClick={() => setMeasure('amount')}>Value</button>
        </div>
      </div>
      <div className={styles.chartWrap}>
        <svg viewBox={`0 0 ${W} ${H}`} className={styles.chart} role="img" aria-label={`${measure === 'bookings' ? 'Bookings' : 'Booking value'} per day for the last 30 days`} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? styles.axisLine : styles.gridLine} />
              <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" className={styles.axisText}>{measure === 'bookings' ? t : compactRupees(t)}</text>
            </g>
          ))}
          {trend.map((d, i) => {
            const v = values[i];
            const x = PAD.left + i * slot + (slot - barW) / 2;
            const h = Math.max(0, y(0) - y(v));
            const r = Math.min(4, barW / 2, h);
            return (
              <g key={d.day} onMouseEnter={() => setHover(i)}>
                <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent" />
                {v > 0 && <path d={roundedTop(x, y(v), barW, h, r)} className={hover === i ? styles.barOn : styles.bar} />}
                {(i % 5 === 0 || i === trend.length - 1) && <text x={x + barW / 2} y={H - 8} textAnchor="middle" className={styles.axisText}>{dayLabel(d.day)}</text>}
              </g>
            );
          })}
        </svg>
        {hovered && hover !== null && (
          <div className={styles.tooltip} style={{ left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%` }} role="status">
            <strong>{dayLabel(hovered.day)}</strong>
            <span>{plural(hovered.bookings, 'booking')}</span>
            <span>{rupees(hovered.amount)}</span>
          </div>
        )}
      </div>
      <table className={styles.srOnly}>
        <caption>Confirmed bookings per day</caption>
        <thead><tr><th>Day</th><th>Bookings</th><th>Value</th></tr></thead>
        <tbody>{trend.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.bookings}</td><td>{show(d.amount)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

/** A bar with its top corners rounded and a flat base on the axis. */
const roundedTop = (x: number, top: number, w: number, h: number, r: number) =>
  `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${top + h}Z`;

/** 1, 2 or 5 times a power of ten, giving about four gridlines. */
const niceStep = (max: number) => {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / power;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * power;
};

const compactRupees = (v: number) => (v >= 100_000 ? `${(v / 100_000).toFixed(v % 100_000 ? 1 : 0)}L` : v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : String(v));

