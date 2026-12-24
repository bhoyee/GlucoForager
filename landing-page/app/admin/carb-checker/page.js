'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';

function Switch({ on, busy, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      onClick={() => onChange(!on)}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', cursor: busy ? 'wait' : 'pointer', padding: 0 }}
    >
      <span style={{ width: 46, height: 26, borderRadius: 999, background: on ? '#0D9488' : '#cbd5e1', position: 'relative', transition: 'background .2s' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: 'white', transition: 'left .2s' }} />
      </span>
      <strong style={{ color: on ? '#0D9488' : '#475569' }}>{on ? 'On' : 'Off'}</strong>
    </button>
  );
}

function Tile({ label, value, note }) {
  return (
    <div style={{ border: '1px solid #e5eee9', borderRadius: 14, padding: '12px 14px', background: 'white' }}>
      <div style={{ fontSize: 13, color: '#5b7267', fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{value}</div>
      {note ? <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{note}</div> : null}
    </div>
  );
}

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');

export default function AdminCarbCheckerPage() {
  const router = useRouter();
  const token = useMemo(() => (typeof window === 'undefined' ? null : localStorage.getItem('adminToken')), []);
  const [data, setData] = useState(null);
  const [cap, setCap] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const call = async (method, body) => {
    const res = await fetch(`${API_URL}/api/admin/carb-checker`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) {
      localStorage.removeItem('adminToken');
      router.push('/admin');
      return null;
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof json?.detail === 'string' ? json.detail : 'Request failed.');
    return json;
  };

  const load = (d) => {
    if (!d) return;
    setData(d);
    setCap(String(d.daily_cap));
  };

  useEffect(() => {
    if (!token) {
      router.push('/admin');
      return;
    }
    call('GET').then(load).catch((e) => setMessage(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const save = async (body) => {
    setBusy(true);
    setMessage('');
    try {
      load(await call('PUT', body));
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };

  const s = data?.stats;
  const capNumber = Number.parseInt(cap, 10);
  const capValid = Number.isFinite(capNumber) && capNumber >= 0 && capNumber <= 1000;

  return (
    <div className="admin-card">
      <h2 className="admin-title">Free carb checker</h2>
      <p className="admin-subtitle">
        The public page at{' '}
        <a href="/carb-checker" target="_blank" rel="noreferrer" style={{ color: '#0D9488', fontWeight: 700 }}>
          glucoforager.com/carb-checker
        </a>
        . Anyone can check {data?.per_visitor_per_day || 3} meals a day without signing up, then gets sent to the app. Meals someone already
        checked are free; only new ones use AI and count toward the daily cap.
      </p>
      {message ? <p className="admin-error">{message}</p> : null}
      {!data && !message ? <p className="admin-subtitle">Loading…</p> : null}

      {data ? (
        <>
          <section style={{ marginTop: 18, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div>
              <div style={{ fontWeight: 800, color: '#1b3b2f', marginBottom: 6 }}>Checker on the website</div>
              <Switch
                on={data.enabled}
                busy={busy}
                label="Carb checker on the website"
                onChange={(v) => {
                  if (!v && !window.confirm('Turn the carb checker off? Visitors will see a "get the app" message instead.')) return;
                  save({ enabled: v });
                }}
              />
            </div>
            <div>
              <label htmlFor="cap" style={{ display: 'block', fontWeight: 800, color: '#1b3b2f', marginBottom: 6 }}>
                New AI checks per day (whole site)
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="cap"
                  type="number"
                  min={0}
                  max={1000}
                  value={cap}
                  onChange={(e) => setCap(e.target.value)}
                  style={{ width: 110, padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 10, fontSize: 15 }}
                />
                <button
                  type="button"
                  className="admin-button"
                  disabled={busy || !capValid || capNumber === data.daily_cap}
                  onClick={() => save({ daily_cap: capNumber })}
                >
                  Save
                </button>
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                Most it can cost a day: about ${((capValid ? capNumber : data.daily_cap) * s.cost_per_check_usd).toFixed(2)}
              </div>
            </div>
          </section>

          <section style={{ marginTop: 20, display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            <Tile label="Checks today" value={s.today.checks} note={`${s.today.ai_calls} of ${data.daily_cap} new AI checks used`} />
            <Tile label="Checks, last 30 days" value={s.totals.checks} />
            <Tile label="“Get the app” taps, 30 days" value={s.totals.app_clicks} note={`${pct(s.totals.app_clicks, s.totals.checks)} of checks`} />
            <Tile label="Turned away by a limit, 30 days" value={s.totals.limited} />
            <Tile label="AI cost, 30 days" value={`$${s.cost_usd.toFixed(2)}`} note={`${s.totals.ai_calls} new checks`} />
          </section>
          <p className="admin-subtitle" style={{ marginTop: 10 }}>
            To see whether it brings users, compare “Get the app” taps here with new signups on the Retention page.
          </p>

          <section style={{ marginTop: 18 }}>
            <h3 className="admin-title" style={{ fontSize: 17 }}>By day</h3>
            {s.daily.length ? (
              <div style={{ overflowX: 'auto', marginTop: 8 }}>
                <table className="admin-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left' }}>Day (UTC)</th>
                      <th style={{ textAlign: 'right' }}>Checks</th>
                      <th style={{ textAlign: 'right' }}>New AI checks</th>
                      <th style={{ textAlign: 'right' }}>Turned away</th>
                      <th style={{ textAlign: 'right' }}>App taps</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.daily.map((d) => (
                      <tr key={d.day}>
                        <td>{d.day}</td>
                        <td style={{ textAlign: 'right' }}>{d.checks}</td>
                        <td style={{ textAlign: 'right' }}>{d.ai_calls}</td>
                        <td style={{ textAlign: 'right' }}>{d.limited}</td>
                        <td style={{ textAlign: 'right' }}>{d.app_clicks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="admin-subtitle">No checks yet.</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
