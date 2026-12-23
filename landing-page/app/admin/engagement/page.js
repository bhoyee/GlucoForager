'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';

function PushPreview({ title, body }) {
  return (
    <div style={{ background: '#f1f5f9', borderRadius: 14, padding: '10px 12px', display: 'flex', gap: 10, maxWidth: 420 }}>
      <img src="/images/logo.png" alt="" width={34} height={34} style={{ borderRadius: 8, flex: 'none', objectFit: 'contain', background: 'white' }} />
      <div>
        <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>GlucoForager · now</div>
        <div style={{ fontWeight: 800, color: '#0f172a' }}>{title}</div>
        <div style={{ fontSize: 14, color: '#334155' }}>{body}</div>
      </div>
    </div>
  );
}

function EmailPreview({ email }) {
  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 14, padding: 16, maxWidth: 520, background: 'white' }}>
      <div style={{ fontSize: 12, color: '#64748b' }}>Subject</div>
      <div style={{ fontWeight: 800, marginBottom: 10 }}>{email.subject}</div>
      <h4 style={{ color: '#0FB7A5', margin: '0 0 6px' }}>{email.heading}</h4>
      {/* Our own fixed template text from the server, not user input. */}
      <div style={{ fontSize: 14 }} dangerouslySetInnerHTML={{ __html: email.body_html }} />
      <span style={{ display: 'inline-block', background: '#0D9488', color: 'white', fontWeight: 800, padding: '9px 14px', borderRadius: 10, marginTop: 6 }}>
        Open GlucoForager
      </span>
      <div style={{ fontSize: 12, color: '#6b7280', marginTop: 10 }}>Includes an unsubscribe link.</div>
    </div>
  );
}

function Switch({ on, busy, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      onClick={() => onChange(!on)}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', cursor: busy ? 'wait' : 'pointer', padding: 0,
      }}
    >
      <span style={{ width: 46, height: 26, borderRadius: 999, background: on ? '#0D9488' : '#cbd5e1', position: 'relative', transition: 'background .2s' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: 'white', transition: 'left .2s' }} />
      </span>
      <strong style={{ color: on ? '#0D9488' : '#475569' }}>{on ? 'On' : 'Off'}</strong>
    </button>
  );
}

export default function AdminEngagementPage() {
  const router = useRouter();
  const token = useMemo(() => (typeof window === 'undefined' ? null : localStorage.getItem('adminToken')), []);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const call = async (method, body) => {
    const res = await fetch(`${API_URL}/api/admin/engagement`, {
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

  useEffect(() => {
    if (!token) {
      router.push('/admin');
      return;
    }
    call('GET').then((d) => d && setData(d)).catch((e) => setMessage(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const toggle = async (key, value, what) => {
    if (value && !window.confirm(`Turn on ${what}? Real users will start receiving it from the next scheduled time.`)) return;
    setBusy(true);
    setMessage('');
    try {
      const d = await call('PUT', { [key]: value });
      if (d) setData(d);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };

  const p = data?.previews;
  const sent = data?.sent_last_30_days || {};

  return (
    <div className="admin-card">
      <h2 className="admin-title">Engagement messages</h2>
      <p className="admin-subtitle">
        Automatic messages that bring people back. Both start <strong>off</strong>: read the previews, then switch on. Check the effect on the
        Retention page.
      </p>
      {message ? <p className="admin-error">{message}</p> : null}
      {!data && !message ? <p className="admin-subtitle">Loading…</p> : null}

      {data ? (
        <>
          <section style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid #e5eee9' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h3 className="admin-title" style={{ fontSize: 17 }}>Come-back nudge for new users</h3>
                <p className="admin-subtitle" style={{ marginTop: 2 }}>
                  For new users who stop opening the app. A push if they allowed notifications, otherwise an email. Each person gets each one
                  at most once. Sent in the last 30 days: {sent.comeback_push || 0} push, {sent.comeback_email || 0} email.
                </p>
              </div>
              <Switch on={data.comeback_enabled} busy={busy} label="Come-back nudge" onChange={(v) => toggle('comeback_enabled', v, 'the come-back nudge')} />
            </div>
            {p.comeback.map((stage) => (
              <div key={stage.stage} style={{ marginTop: 16 }}>
                <div style={{ fontWeight: 800, color: '#1b3b2f', marginBottom: 8 }}>{stage.when}</div>
                <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', alignItems: 'start' }}>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <small style={{ color: '#5b7267', fontWeight: 700 }}>Push</small>
                    <PushPreview {...stage.push} />
                    {stage.push_with_meal ? (
                      <>
                        <small style={{ color: '#5b7267', fontWeight: 700 }}>Push, if they logged a meal before</small>
                        <PushPreview {...stage.push_with_meal} />
                      </>
                    ) : null}
                  </div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <small style={{ color: '#5b7267', fontWeight: 700 }}>Email (only if notifications are off)</small>
                    <EmailPreview email={stage.email} />
                  </div>
                </div>
              </div>
            ))}
          </section>

          <section style={{ marginTop: 26, paddingTop: 16, borderTop: '1px solid #e5eee9' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h3 className="admin-title" style={{ fontSize: 17 }}>Sunday “your week” push</h3>
                <p className="admin-subtitle" style={{ marginTop: 2 }}>
                  {p.weekly_recap.when}. Tapping it opens the Weekly recap screen. Sent in the last 30 days: {sent.weekly_recap || 0}.
                </p>
              </div>
              <Switch on={data.weekly_recap_enabled} busy={busy} label="Weekly recap push" onChange={(v) => toggle('weekly_recap_enabled', v, 'the Sunday weekly recap push')} />
            </div>
            <div style={{ marginTop: 12 }}>
              <small style={{ color: '#5b7267', fontWeight: 700 }}>Example (numbers are each person&apos;s own)</small>
              <div style={{ marginTop: 8 }}>
                <PushPreview {...p.weekly_recap.push} />
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
