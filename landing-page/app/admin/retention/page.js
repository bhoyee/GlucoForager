'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';
const BAR = '#0D9488';
const INK = '#1b3b2f';
const MUTED = '#5b7267';
const GRID = '#e5eee9';

const RANGES = [
  { key: 8, label: '8 weeks' },
  { key: 12, label: '12 weeks' },
  { key: 26, label: '6 months' },
];

const fmtWeek = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const pct = (v) => (typeof v === 'number' ? `${Math.round(v)}%` : '—');

function Stat({ label, value, detail, highlight }) {
  return (
    <div className="admin-perf-stat" style={highlight ? { borderColor: BAR, background: '#f0fbf8' } : undefined}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

// Single-series bar chart: baseline-anchored bars, hover tooltip per bar, optional goal line.
function BarChart({ items, max, goal, format, ariaLabel }) {
  const [hover, setHover] = useState(null);
  const top = Math.max(max || 0, goal || 0, 1);
  const ticks = [0, 0.5, 1].map((f) => Math.round(top * f));
  const height = 180;
  return (
    <div style={{ position: 'relative', paddingLeft: 36, marginTop: 12 }} role="img" aria-label={ariaLabel}>
      <div style={{ position: 'relative', height }}>
        {ticks.map((t) => (
          <div key={t} style={{ position: 'absolute', left: -36, right: 0, bottom: (t / top) * height, borderTop: `1px solid ${GRID}` }}>
            <span style={{ position: 'absolute', left: 0, top: -8, width: 30, textAlign: 'right', fontSize: 11, color: MUTED }}>{format(t)}</span>
          </div>
        ))}
        {goal ? (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: (goal / top) * height, borderTop: '2px dashed #334155', zIndex: 2 }}>
            <span style={{ position: 'absolute', right: 0, top: -20, fontSize: 11, fontWeight: 800, color: '#334155', background: 'white', padding: '0 4px' }}>
              Goal {format(goal)}
            </span>
          </div>
        ) : null}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end', gap: 2 }}>
          {items.map((item, i) => {
            const h = item.value == null ? 0 : Math.max(2, (item.value / top) * height);
            return (
              <div
                key={item.key}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', cursor: 'default', position: 'relative' }}
              >
                {item.value == null ? (
                  <span style={{ fontSize: 10, color: MUTED, marginBottom: 4, writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>too new</span>
                ) : (
                  <div
                    style={{
                      width: '70%',
                      maxWidth: 34,
                      height: h,
                      background: BAR,
                      opacity: item.faded ? 0.45 : hover === null || hover === i ? 1 : 0.6,
                      borderRadius: '4px 4px 0 0',
                    }}
                  />
                )}
                {hover === i ? (
                  <div
                    style={{
                      position: 'absolute', bottom: Math.min(h + 8, height - 10), left: '50%', transform: 'translateX(-50%)',
                      background: '#0f172a', color: 'white', fontSize: 12, padding: '6px 9px', borderRadius: 8,
                      whiteSpace: 'nowrap', zIndex: 5, pointerEvents: 'none',
                    }}
                  >
                    <div style={{ fontWeight: 800 }}>{item.tipTitle}</div>
                    <div>{item.tip}</div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 2, marginTop: 6 }}>
        {items.map((item, i) => (
          <div key={item.key} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: MUTED, overflow: 'hidden', whiteSpace: 'nowrap' }}>
            {items.length > 14 && i % 2 ? '' : item.label}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminRetentionPage() {
  const router = useRouter();
  const token = useMemo(() => (typeof window === 'undefined' ? null : localStorage.getItem('adminToken')), []);
  const [weeks, setWeeks] = useState(12);
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      router.push('/admin');
      return undefined;
    }
    let active = true;
    (async () => {
      setIsLoading(true);
      setMessage('');
      try {
        const res = await fetch(`${API_URL}/api/admin/retention?weeks=${weeks}`, { headers: { Authorization: `Bearer ${token}` } });
        if (res.status === 401) {
          localStorage.removeItem('adminToken');
          router.push('/admin');
          return;
        }
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof body?.detail === 'string' ? body.detail : 'Request failed.');
        if (active) setData(body);
      } catch (error) {
        if (active) setMessage(error.message || 'Failed to load retention.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, weeks, router]);

  const s = data?.summary || {};
  const goal = data?.goal_regular_pct || 40;
  const cohorts = data?.cohorts || [];
  const weekly = data?.weekly_active || [];

  const regularBars = cohorts.map((c) => ({
    key: c.week_start,
    label: fmtWeek(c.week_start),
    value: c.regular_eligible ? c.regular_pct : null,
    tipTitle: `Signed up week of ${fmtWeek(c.week_start)}`,
    tip: c.regular_eligible ? `${c.regular} of ${c.regular_eligible} came back regularly (${pct(c.regular_pct)})` : `${c.signups} signups, first 4 weeks not over yet`,
  }));
  const activeBars = weekly.map((w) => ({
    key: w.week_start,
    label: fmtWeek(w.week_start),
    value: w.active_users,
    faded: w.partial,
    tipTitle: `Week of ${fmtWeek(w.week_start)}${w.partial ? ' (so far)' : ''}`,
    tip: `${w.active_users} people used the app`,
  }));
  const maxActive = Math.max(1, ...weekly.map((w) => w.active_users));

  return (
    <div className="admin-card">
      <h2 className="admin-title">Retention</h2>
      <p className="admin-subtitle">
        How many new users keep coming back. <strong>Regular</strong> means they used the app in at least 3 of their first 4 weeks: the
        number your {goal}% goal is measured on.
      </p>

      <div className="admin-toolbar" style={{ marginTop: 16 }}>
        <div className="admin-perf-filter" role="group" aria-label="Range">
          {RANGES.map((r) => (
            <button key={r.key} type="button" className={weeks === r.key ? 'is-active' : ''} aria-pressed={weeks === r.key} onClick={() => setWeeks(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {message ? <p className="admin-error">{message}</p> : null}
      {isLoading && !data ? <p className="admin-subtitle">Loading…</p> : null}

      {data ? (
        <>
          <div className="admin-perf-stats">
            <Stat
              highlight
              label="Regular users"
              value={pct(s.regular_pct)}
              detail={s.regular_eligible ? `${s.regular_users} of ${s.regular_eligible} signups old enough · goal ${goal}%` : 'No signup is 4 weeks old yet'}
            />
            <Stat label="Came back in week 1" value={pct(s.week1_pct)} detail="Used the app again in days 1-7" />
            <Stat label="Did something on day 1" value={pct(s.first_day_action_pct)} detail="Logged, scanned or got recipes on signup day" />
            <Stat label="Active last 7 days" value={s.active_last_7_days ?? '—'} detail="People who used the app" />
            <Stat label="Signups last 7 days" value={s.signups_last_7_days ?? '—'} detail={`${s.signups ?? 0} in this range`} />
          </div>

          <h3 className="admin-title" style={{ fontSize: 16, marginTop: 22 }}>Regular users by signup week</h3>
          <p className="admin-subtitle" style={{ marginTop: 2 }}>Share of each week&apos;s signups who used the app in 3 of their first 4 weeks.</p>
          <BarChart items={regularBars} max={100} goal={goal} format={(v) => `${v}%`} ariaLabel="Regular users by signup week" />

          <h3 className="admin-title" style={{ fontSize: 16, marginTop: 26 }}>Weekly active users</h3>
          <p className="admin-subtitle" style={{ marginTop: 2 }}>Everyone who used the app each week (this week is faded until it ends).</p>
          <BarChart items={activeBars} max={maxActive} format={(v) => String(v)} ariaLabel="Weekly active users" />

          <h3 className="admin-title" style={{ fontSize: 16, marginTop: 26 }}>By signup week</h3>
          <div className="admin-table-wrap" style={{ marginTop: 10 }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Signed up (week of)</th>
                  <th>Signups</th>
                  <th>Did something day 1</th>
                  <th>Back week 1</th>
                  <th>Week 2</th>
                  <th>Week 3</th>
                  <th>Week 4</th>
                  <th>Regular</th>
                </tr>
              </thead>
              <tbody>
                {[...cohorts].reverse().map((c) => (
                  <tr key={c.week_start}>
                    <td>{fmtWeek(c.week_start)}</td>
                    <td>{c.signups}</td>
                    <td>{c.signups ? pct(c.first_day_action_pct) : '—'}</td>
                    {[1, 2, 3, 4].map((w) => (
                      <td key={w} title={c[`week${w}_eligible`] ? `${c[`week${w}`]} of ${c[`week${w}_eligible`]}` : 'Not over yet'}>
                        {c[`week${w}_eligible`] ? pct(c[`week${w}_pct`]) : '—'}
                      </td>
                    ))}
                    <td style={{ fontWeight: 800, color: typeof c.regular_pct === 'number' && c.regular_pct >= goal ? BAR : INK }}>
                      {c.regular_eligible ? `${pct(c.regular_pct)} (${c.regular}/${c.regular_eligible})` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="admin-subtitle" style={{ marginTop: 10, fontSize: 12 }}>
            “—” means that week isn&apos;t over yet for those users. Daily app use is recorded from 23 Dec 2026; earlier weeks are rebuilt from
            meals, readings, scans and recipes, so app opens without any action before that date aren&apos;t counted.
          </p>
        </>
      ) : null}
    </div>
  );
}
