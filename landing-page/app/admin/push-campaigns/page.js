'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { confirmDialog } from '../ui/ConfirmDialog';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';

const C = {
  ink: '#0f172a',
  sub: '#475569',
  muted: '#64748b',
  line: '#e5eee9',
  brand: '#0D9488',
  brandSoft: '#ecfdf5',
  good: '#15803d',
  warn: '#b45309',
  bad: '#b91c1c',
  pending: '#94a3b8',
};

const AUDIENCE_LABELS = {
  all: 'Everyone',
  free: 'Free users',
  premium: 'Premium users',
};
const STATE_STYLE = {
  draft: { label: 'Draft', bg: '#f1f5f9', fg: '#334155' },
  scheduled: { label: 'Scheduled', bg: '#eff6ff', fg: '#1d4ed8' },
  sending: { label: 'Sending…', bg: '#fef3c7', fg: '#92400e' },
  sent: { label: 'Sent', bg: '#dcfce7', fg: '#166534' },
  failed: { label: 'Failed', bg: '#fee2e2', fg: '#991b1b' },
  archived: { label: 'Archived', bg: '#f1f5f9', fg: '#64748b' },
};
const MODE_LABELS = {
  send_now: 'Sent',
  resend: 'Sent again',
  scheduled: 'Scheduled send',
  test: 'Test',
};
// What each Expo/Apple/Google error means, in plain words.
const REASONS = {
  DeviceNotRegistered: 'The app was uninstalled or notifications were turned off on that phone. It won’t be sent to again.',
  InvalidCredentials:
    'A push key is missing or wrong in Expo (Firebase for Android, Apple for iPhone). Nobody on that platform gets notifications until it’s fixed.',
  MessageTooBig: 'The notification was too long.',
  MessageRateExceeded: 'Too many notifications were sent to that phone too quickly.',
  MismatchSenderId: 'The phone’s app was built with a different Firebase project.',
  Refused: 'Expo refused it.',
};
const FILTERS = [
  ['all', 'All'],
  ['draft', 'Drafts'],
  ['scheduled', 'Scheduled'],
  ['sent', 'Sent'],
  ['archived', 'Archived'],
];

const emptyForm = {
  title: '',
  body: '',
  deeplink: 'LogMeal',
  audience: 'all',
  when: 'now',
  scheduleLocal: '',
};

const fmt = (iso, opts) =>
  iso
    ? new Date(iso).toLocaleString(
        undefined,
        opts || {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        },
      )
    : '–';
const fmtZone = (date, timeZone) =>
  date.toLocaleString('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function Badge({ state }) {
  const s = STATE_STYLE[state] || STATE_STYLE.draft;
  return (
    <span
      style={{
        background: s.bg,
        color: s.fg,
        borderRadius: 999,
        padding: '3px 10px',
        fontSize: 12,
        fontWeight: 800,
        whiteSpace: 'nowrap',
      }}
    >
      {s.label}
    </span>
  );
}

function Tile({ label, value, note, tone }) {
  return (
    <div
      style={{
        border: `1px solid ${C.line}`,
        borderRadius: 14,
        padding: '14px 16px',
        background: 'white',
      }}
    >
      <div style={{ fontSize: 13, color: '#5b7267', fontWeight: 700 }}>{label}</div>
      <div
        style={{
          fontSize: 28,
          fontWeight: 800,
          color: tone || C.ink,
          marginTop: 2,
          lineHeight: 1.15,
        }}
      >
        {value}
      </div>
      {note ? <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>{note}</div> : null}
    </div>
  );
}

// Delivered / not delivered / waiting, as one bar.
function DeliveryBar({ send, compact }) {
  if (!send) return <span style={{ color: C.muted, fontSize: 13 }}>Not sent yet</span>;
  if (!send.tracked) {
    return (
      <span style={{ color: C.muted, fontSize: 13 }} title="Sent before delivery tracking was added on 31 Dec 2026">
        {send.accepted} accepted · delivery not tracked
      </span>
    );
  }
  const total = Math.max(send.total, 1);
  const parts = [
    { n: send.delivered, color: C.good, label: 'Delivered' },
    {
      n: send.not_delivered + send.refused,
      color: C.bad,
      label: 'Not delivered',
    },
    { n: send.pending || 0, color: C.pending, label: 'Waiting for receipt' },
  ];
  return (
    <div style={{ minWidth: compact ? 160 : 240 }}>
      <div
        style={{
          display: 'flex',
          height: 8,
          borderRadius: 999,
          overflow: 'hidden',
          background: '#f1f5f9',
          gap: 2,
        }}
      >
        {parts.map((p) =>
          p.n ? (
            <div
              key={p.label}
              title={`${p.label}: ${p.n}`}
              style={{
                width: `${(p.n / total) * 100}%`,
                background: p.color,
                borderRadius: 4,
              }}
            />
          ) : null,
        )}
      </div>
      <div
        style={{
          fontSize: 12,
          color: C.sub,
          marginTop: 5,
          display: 'flex',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <span>
          <strong style={{ color: C.ink }}>{send.delivered}</strong> delivered
        </span>
        {send.not_delivered + send.refused ? (
          <span>
            <strong style={{ color: C.ink }}>{send.not_delivered + send.refused}</strong> not delivered
          </span>
        ) : null}
        {send.pending ? (
          <span>
            <strong style={{ color: C.ink }}>{send.pending}</strong> waiting
          </span>
        ) : null}
        <span style={{ color: C.muted }}>of {send.total} {send.total === 1 ? 'phone' : 'phones'}</span>
      </div>
    </div>
  );
}

function PhonePreview({ title, body, platform }) {
  const t = title.trim() || 'Notification title';
  const b = body.trim() || 'Your message appears here.';
  const ios = platform === 'ios';
  return (
    <div
      style={{
        width: 300,
        maxWidth: '100%',
        borderRadius: 34,
        padding: '18px 12px 26px',
        background: ios ? 'linear-gradient(160deg,#1e3a8a,#0f766e)' : 'linear-gradient(160deg,#134e4a,#1f2937)',
        boxShadow: '0 18px 40px rgba(15,23,42,.22)',
        border: '6px solid #0b1220',
      }}
    >
      <div
        style={{
          textAlign: 'center',
          color: 'rgba(255,255,255,.9)',
          fontSize: 34,
          fontWeight: 300,
          margin: '6px 0 14px',
        }}
      >
        9:41
      </div>
      <div
        style={{
          background: ios ? 'rgba(255,255,255,.82)' : '#ffffff',
          borderRadius: ios ? 18 : 14,
          padding: '10px 12px',
          backdropFilter: 'blur(8px)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            fontSize: 11,
            color: '#475569',
            marginBottom: 4,
          }}
        >
          <img src="/images/logo.png" alt="" width={16} height={16} style={{ borderRadius: 4 }} />
          <span style={{ fontWeight: 700 }}>{ios ? 'GLUCOFORAGER' : 'GlucoForager'}</span>
          <span style={{ marginLeft: 'auto' }}>now</span>
        </div>
        <div
          style={{
            fontWeight: 700,
            fontSize: 14,
            color: '#0f172a',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {t}
        </div>
        <div
          style={{
            fontSize: 13,
            color: '#1e293b',
            marginTop: 2,
            display: '-webkit-box',
            WebkitLineClamp: ios ? 4 : 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {b}
        </div>
      </div>
    </div>
  );
}

function Counter({ n, soft, max }) {
  const color = n > max ? C.bad : n > soft ? C.warn : C.muted;
  return (
    <span style={{ fontSize: 12, color, fontWeight: 600 }}>
      {n}/{max}
      {n > soft && n <= max ? ' · may be cut off' : ''}
    </span>
  );
}

// Overlays render on <body>, so admin layout styles (transforms, overflow) can't clip them.
function Overlay({ children }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}

const labelStyle = {
  display: 'block',
  fontWeight: 800,
  color: '#1b3b2f',
  marginBottom: 6,
  fontSize: 14,
};
const inputStyle = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid #cbd5e1',
  borderRadius: 10,
  fontSize: 15,
  boxSizing: 'border-box',
};

export default function AdminPushCampaignsPage() {
  const router = useRouter();
  const token = useMemo(() => (typeof window === 'undefined' ? null : localStorage.getItem('adminToken')), []);

  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const [editor, setEditor] = useState(null); // { id|null, form }
  const [platform, setPlatform] = useState('android');
  const [testEmail, setTestEmail] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [failures, setFailures] = useState(null);

  const call = useCallback(
    async (path, method = 'GET', body) => {
      const res = await fetch(`${API_URL}/api/admin/push-campaigns${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401) {
        localStorage.removeItem('adminToken');
        router.push('/admin');
        throw new Error('Signed out.');
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detailText = typeof json?.detail === 'string' ? json.detail : Array.isArray(json?.detail) ? json.detail[0]?.msg : null;
        throw new Error(detailText || 'Request failed.');
      }
      return json;
    },
    [token, router],
  );

  const load = useCallback(async () => {
    try {
      setData(await call(''));
    } catch (e) {
      setMessage(e.message);
    }
  }, [call]);

  const loadDetail = useCallback(
    async (id) => {
      try {
        setDetail(await call(`/${id}`));
      } catch (e) {
        setMessage(e.message);
      }
    },
    [call],
  );

  useEffect(() => {
    if (!token) {
      router.push('/admin');
      return;
    }
    load();
  }, [token, load, router]);

  const flash = (text) => {
    setNotice(text);
    setTimeout(() => setNotice(''), 4000);
  };

  // While something is sending or waiting for receipts, keep the numbers fresh.
  const live = useMemo(
    () =>
      (data?.items || []).some((c) => c.state === 'sending' || (c.latest_send && c.latest_send.tracked && !c.latest_send.receipts_done)) ||
      (detail?.sends || []).some((s) => s.status === 'queued' || s.status === 'sending' || (s.tracked && !s.receipts_done)),
    [data, detail],
  );
  const liveRef = useRef(live);
  liveRef.current = live;
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => {
      if (!liveRef.current) return;
      load();
      if (detailId) loadDetail(detailId);
    }, 8000);
    return () => clearInterval(timer);
  }, [live, load, loadDetail, detailId]);

  const items = data?.items || [];
  const shown = items.filter((c) =>
    filter === 'all' ? c.state !== 'archived' : filter === 'sent' ? c.state === 'sent' || c.state === 'failed' : c.state === filter,
  );
  const countFor = (key) =>
    items.filter((c) =>
      key === 'all' ? c.state !== 'archived' : key === 'sent' ? c.state === 'sent' || c.state === 'failed' : c.state === key,
    ).length;

  const audiences = data?.audiences || {};
  const deeplinks = data?.deeplinks || [];
  const reach = audiences.all || { devices: 0, people: 0, by_platform: {} };
  const last30 = data?.last_30_days || {};
  const resolved = (last30.delivered || 0) + (last30.not_delivered || 0) + (last30.refused || 0);

  // ---------- editor ----------
  const openNew = (prefill) => {
    setEditor({ id: null, form: { ...emptyForm, ...(prefill || {}) } });
    setPlatform('android');
  };
  const openEdit = (c) => {
    setEditor({
      id: c.id,
      form: {
        title: c.title,
        body: c.body,
        deeplink: c.deeplink || '',
        audience: c.audience,
        when: c.scheduled_at ? 'later' : 'now',
        scheduleLocal: toLocalInput(c.scheduled_at),
      },
    });
  };
  const setField = (k, v) => setEditor((e) => ({ ...e, form: { ...e.form, [k]: v } }));

  const f = editor?.form;
  const scheduleDate = f?.when === 'later' && f.scheduleLocal ? new Date(f.scheduleLocal) : null;
  const scheduleValid = scheduleDate && !Number.isNaN(scheduleDate.getTime()) && scheduleDate.getTime() > Date.now() + 2 * 60 * 1000;
  const formValid = f && f.title.trim() && f.body.trim() && f.title.length <= 80 && f.body.length <= 500;
  const target = f ? audiences[f.audience] || { devices: 0, people: 0, by_platform: {} } : null;

  const payload = (scheduled) => ({
    title: f.title.trim(),
    body: f.body.trim(),
    deeplink: f.deeplink || null,
    audience: f.audience,
    status: 'draft',
    scheduled_at: scheduled && scheduleDate ? scheduleDate.toISOString() : null,
  });

  const save = async (scheduled) => {
    const saved = editor.id ? await call(`/${editor.id}`, 'PUT', payload(scheduled)) : await call('', 'POST', payload(scheduled));
    setEditor((e) => (e ? { ...e, id: saved.id } : e));
    return saved;
  };

  const run = async (fn) => {
    setBusy(true);
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };

  const onSaveDraft = () =>
    run(async () => {
      await save(false);
      setEditor(null);
      flash('Draft saved.');
      await load();
    });

  const onSchedule = () =>
    run(async () => {
      await save(true);
      setEditor(null);
      flash(`Scheduled for ${fmtZone(scheduleDate, 'Europe/London')} UK time.`);
      await load();
    });

  const confirmSend = async (c) => {
    const a = audiences[c.audience] || { devices: 0, people: 0 };
    return confirmDialog({
      title: 'Send this notification now?',
      message: `“${c.title}” goes to ${a.people} ${a.people === 1 ? 'person' : 'people'} (${a.devices} phones) right away. This can’t be undone.`,
      confirmLabel: 'Send now',
      tone: 'warning',
    });
  };

  const onSendNow = () =>
    run(async () => {
      if (!(await confirmSend({ title: f.title, audience: f.audience }))) return;
      const saved = await save(false);
      await call(`/${saved.id}/send`, 'POST');
      setEditor(null);
      flash('Sending… delivery results appear within a few minutes.');
      await load();
      openDetail(saved.id);
    });

  const onTest = () =>
    run(async () => {
      const email = testEmail.trim();
      if (!email) throw new Error('Enter the email of an account to send the test to.');
      const saved = await save(f.when === 'later' && scheduleValid);
      const res = await call(`/${saved.id}/test`, 'POST', { email });
      flash(`Test sent to ${res.phones} ${res.phones === 1 ? 'phone' : 'phones'} on ${email}.`);
      await load();
    });

  // ---------- list actions ----------
  const sendExisting = (c) =>
    run(async () => {
      if (!(await confirmSend(c))) return;
      await call(`/${c.id}/${c.latest_send ? 'resend' : 'send'}`, 'POST');
      flash('Sending… delivery results appear within a few minutes.');
      await load();
      openDetail(c.id);
    });

  const cancelSchedule = (c) =>
    run(async () => {
      await call(`/${c.id}`, 'PUT', {
        title: c.title,
        body: c.body,
        deeplink: c.deeplink,
        audience: c.audience,
        status: 'draft',
        scheduled_at: null,
      });
      flash('Schedule cancelled. It’s a draft again.');
      await load();
    });

  const setArchived = (c, archived) =>
    run(async () => {
      await call(`/${c.id}`, 'PUT', {
        title: c.title,
        body: c.body,
        deeplink: c.deeplink,
        audience: c.audience,
        status: archived ? 'archived' : 'draft',
        scheduled_at: archived ? null : c.scheduled_at,
      });
      await load();
    });

  const remove = (c) =>
    run(async () => {
      if (
        !(await confirmDialog({
          title: 'Delete this campaign?',
          message: `“${c.title}” and its history will be removed from this list.`,
          confirmLabel: 'Delete',
          tone: 'danger',
        }))
      )
        return;
      await call(`/${c.id}`, 'DELETE');
      if (detailId === c.id) closeDetail();
      await load();
    });

  const openDetail = (id) => {
    setDetailId(id);
    setDetail(null);
    setFailures(null);
    loadDetail(id);
  };
  const closeDetail = () => {
    setDetailId(null);
    setDetail(null);
    setFailures(null);
  };
  const showFailures = (sendId) =>
    run(async () => {
      setFailures({
        sendId,
        items: (await call(`/${detailId}/failures?send_id=${sendId}`)).items,
      });
    });

  // ---------- render ----------
  return (
    <div className="admin-card">
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2 className="admin-title">Push notifications</h2>
          <p className="admin-subtitle" style={{ maxWidth: 680 }}>
            Write a notification, send yourself a test, then send it now or schedule it. After sending, you can see how many phones actually
            received it and why any didn’t.
          </p>
        </div>
        <button
          type="button"
          className="admin-button"
          onClick={() => openNew()}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
        >
          <span style={{ fontSize: 18, lineHeight: 1 }}>＋</span> New notification
        </button>
      </div>

      {message ? (
        <p className="admin-error" role="alert" style={{ marginTop: 10 }}>
          {message}
        </p>
      ) : null}
      {notice ? (
        <div
          role="status"
          style={{
            marginTop: 10,
            background: C.brandSoft,
            color: '#065f46',
            border: '1px solid #a7f3d0',
            borderRadius: 10,
            padding: '10px 14px',
            fontWeight: 600,
          }}
        >
          {notice}
        </div>
      ) : null}
      {!data && !message ? <p className="admin-subtitle">Loading…</p> : null}

      {data ? (
        <>
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: 12,
              marginTop: 18,
            }}
          >
            <Tile
              label="Phones that can get notifications"
              value={reach.devices}
              note={`${reach.people} people · ${reach.by_platform.android || 0} Android · ${reach.by_platform.ios || 0} iPhone`}
            />
            <Tile label="Delivered, last 30 days" value={last30.delivered || 0} note={`${last30.sends || 0} sends`} tone={C.good} />
            <Tile
              label="Delivery rate, last 30 days"
              value={pct(last30.delivered || 0, resolved)}
              note={resolved ? `${(last30.not_delivered || 0) + (last30.refused || 0)} not delivered` : 'No tracked sends yet'}
            />
            <Tile
              label="Phones switched off"
              value={data.devices?.switched_off || 0}
              note="App uninstalled or notifications off"
              tone={C.muted}
            />
          </section>

          <div
            style={{
              display: 'flex',
              gap: 6,
              marginTop: 22,
              flexWrap: 'wrap',
              borderBottom: `1px solid ${C.line}`,
            }}
          >
            {FILTERS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: '10px 12px',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: 14,
                  color: filter === key ? C.brand : C.sub,
                  borderBottom: `3px solid ${filter === key ? C.brand : 'transparent'}`,
                  marginBottom: -1,
                }}
              >
                {label} <span style={{ color: C.muted, fontWeight: 600 }}>{countFor(key)}</span>
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '42px 16px',
                color: C.sub,
              }}
            >
              <div style={{ fontSize: 34 }}>🔔</div>
              <div style={{ fontWeight: 800, color: C.ink, marginTop: 6 }}>Nothing here yet</div>
              <div style={{ marginTop: 4 }}>Create a notification to send to your users.</div>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
              {shown.map((c) => (
                <div
                  key={c.id}
                  className="push-row"
                  style={{
                    border: `1px solid ${C.line}`,
                    borderRadius: 14,
                    background: 'white',
                    padding: '14px 16px',
                    display: 'grid',
                    gridTemplateColumns: 'minmax(220px, 2fr) minmax(200px, 1.4fr) auto',
                    gap: 16,
                    alignItems: 'center',
                  }}
                >
                  <button type="button" onClick={() => openDetail(c.id)} style={{ all: 'unset', cursor: 'pointer', minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center',
                        flexWrap: 'wrap',
                      }}
                    >
                      <Badge state={c.state} />
                      <span style={{ fontWeight: 800, color: C.ink, fontSize: 15 }}>{c.title}</span>
                    </div>
                    <div
                      style={{
                        color: C.sub,
                        fontSize: 13,
                        marginTop: 4,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 520,
                      }}
                    >
                      {c.body}
                    </div>
                    <div style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>
                      {AUDIENCE_LABELS[c.audience] || c.audience}
                      {c.deeplink ? ` · opens ${deeplinks.find((d) => d.value === c.deeplink)?.label || c.deeplink}` : ''}
                      {c.state === 'scheduled'
                        ? ` · sends ${fmt(c.scheduled_at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                        : ''}
                      {c.latest_send ? ` · last sent ${fmt(c.latest_send.queued_at)}` : ''}
                    </div>
                  </button>
                  <DeliveryBar send={c.latest_send} compact />
                  <div
                    style={{
                      display: 'flex',
                      gap: 6,
                      justifyContent: 'flex-end',
                      flexWrap: 'wrap',
                    }}
                  >
                    <button type="button" className="admin-button secondary admin-button-small" onClick={() => openDetail(c.id)}>
                      Details
                    </button>
                    {c.state === 'archived' ? (
                      <button
                        type="button"
                        className="admin-button secondary admin-button-small"
                        disabled={busy}
                        onClick={() => setArchived(c, false)}
                      >
                        Unarchive
                      </button>
                    ) : (
                      <>
                        {c.state === 'draft' || c.state === 'scheduled' ? (
                          <button type="button" className="admin-button secondary admin-button-small" onClick={() => openEdit(c)}>
                            Edit
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="admin-button secondary admin-button-small"
                            onClick={() =>
                              openNew({
                                title: c.title,
                                body: c.body,
                                deeplink: c.deeplink || '',
                                audience: c.audience,
                              })
                            }
                          >
                            Duplicate
                          </button>
                        )}
                        {c.state === 'scheduled' ? (
                          <button
                            type="button"
                            className="admin-button secondary admin-button-small"
                            disabled={busy}
                            onClick={() => cancelSchedule(c)}
                          >
                            Cancel schedule
                          </button>
                        ) : null}
                        {c.state !== 'sending' ? (
                          <button type="button" className="admin-button admin-button-small" disabled={busy} onClick={() => sendExisting(c)}>
                            {c.latest_send ? 'Send again' : 'Send now'}
                          </button>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}

      {/* ---------- editor ---------- */}
      {editor ? (
        <Overlay>
          <div
            className="admin-modal-backdrop"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15,23,42,.45)',
              zIndex: 60,
              overflowY: 'auto',
              padding: '24px 12px',
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Notification editor"
              style={{
                background: 'white',
                borderRadius: 18,
                maxWidth: 1040,
                margin: '0 auto',
                boxShadow: '0 30px 60px rgba(15,23,42,.25)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '16px 22px',
                  borderBottom: `1px solid ${C.line}`,
                }}
              >
                <h3 style={{ margin: 0, fontSize: 18, color: C.ink }}>{editor.id ? 'Edit notification' : 'New notification'}</h3>
                <button type="button" className="admin-icon-button" aria-label="Close" onClick={() => setEditor(null)}>
                  ✕
                </button>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1.25fr) minmax(280px, 1fr)',
                  gap: 26,
                  padding: 22,
                }}
                className="push-editor-grid"
              >
                <div style={{ display: 'grid', gap: 18, alignContent: 'start' }}>
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                      }}
                    >
                      <label htmlFor="pc-title" style={labelStyle}>
                        Title
                      </label>
                      <Counter n={f.title.length} soft={50} max={80} />
                    </div>
                    <input
                      id="pc-title"
                      style={inputStyle}
                      value={f.title}
                      maxLength={80}
                      placeholder="e.g. Happy New Year from GlucoForager 🎉"
                      onChange={(e) => setField('title', e.target.value)}
                    />
                  </div>
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                      }}
                    >
                      <label htmlFor="pc-body" style={labelStyle}>
                        Message
                      </label>
                      <Counter n={f.body.length} soft={150} max={500} />
                    </div>
                    <textarea
                      id="pc-body"
                      style={{
                        ...inputStyle,
                        minHeight: 96,
                        resize: 'vertical',
                      }}
                      value={f.body}
                      maxLength={500}
                      placeholder="Keep it short and friendly. One clear reason to open the app."
                      onChange={(e) => setField('body', e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="pc-link" style={labelStyle}>
                      When they tap it, open
                    </label>
                    <select id="pc-link" style={inputStyle} value={f.deeplink} onChange={(e) => setField('deeplink', e.target.value)}>
                      <option value="">The app (wherever they left off)</option>
                      {deeplinks.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div style={labelStyle}>Send to</div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0,1fr))',
                        gap: 8,
                      }}
                    >
                      {['all', 'free', 'premium'].map((key) => {
                        const a = audiences[key] || { people: 0, devices: 0 };
                        const on = f.audience === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setField('audience', key)}
                            aria-pressed={on}
                            style={{
                              textAlign: 'left',
                              border: `2px solid ${on ? C.brand : C.line}`,
                              background: on ? C.brandSoft : 'white',
                              borderRadius: 12,
                              padding: '10px 12px',
                              cursor: 'pointer',
                            }}
                          >
                            <div
                              style={{
                                fontWeight: 800,
                                color: C.ink,
                                fontSize: 14,
                              }}
                            >
                              {AUDIENCE_LABELS[key]}
                            </div>
                            <div
                              style={{
                                fontSize: 12,
                                color: C.sub,
                                marginTop: 2,
                              }}
                            >
                              {a.people} people · {a.devices} phones
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <div style={labelStyle}>When</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {[
                        ['now', 'Send now'],
                        ['later', 'Schedule for later'],
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={f.when === key}
                          onClick={() => setField('when', key)}
                          style={{
                            border: `2px solid ${f.when === key ? C.brand : C.line}`,
                            background: f.when === key ? C.brandSoft : 'white',
                            borderRadius: 999,
                            padding: '7px 14px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            color: C.ink,
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {f.when === 'later' ? (
                      <div style={{ marginTop: 10 }}>
                        <input
                          type="datetime-local"
                          aria-label="Send at (your time)"
                          style={{ ...inputStyle, maxWidth: 260 }}
                          value={f.scheduleLocal}
                          onChange={(e) => setField('scheduleLocal', e.target.value)}
                        />
                        <div
                          style={{
                            fontSize: 12,
                            color: scheduleDate && !scheduleValid ? C.bad : C.sub,
                            marginTop: 6,
                          }}
                        >
                          {scheduleDate && !Number.isNaN(scheduleDate.getTime())
                            ? scheduleValid
                              ? `UK ${fmtZone(scheduleDate, 'Europe/London')} · New York ${fmtZone(scheduleDate, 'America/New_York')} · Los Angeles ${fmtZone(scheduleDate, 'America/Los_Angeles')}`
                              : 'Pick a time at least a few minutes from now.'
                            : 'Your local time. 13:00 UK is 8 am New York, a good time for both.'}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div
                    style={{
                      border: `1px dashed #cbd5e1`,
                      borderRadius: 12,
                      padding: 12,
                      background: '#f8fafc',
                    }}
                  >
                    <label htmlFor="pc-test" style={{ ...labelStyle, marginBottom: 4 }}>
                      Send a test first
                    </label>
                    <div style={{ fontSize: 12, color: C.sub, marginBottom: 8 }}>
                      Goes only to that account’s phones. Saves the notification as a draft.
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <input
                        id="pc-test"
                        type="email"
                        style={{ ...inputStyle, flex: '1 1 220px' }}
                        placeholder="account email, e.g. reviewer@glucoforager.com"
                        value={testEmail}
                        onChange={(e) => setTestEmail(e.target.value)}
                      />
                      <button type="button" className="admin-button secondary" disabled={busy || !formValid} onClick={onTest}>
                        Send test
                      </button>
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    justifyItems: 'center',
                    alignContent: 'start',
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      background: '#f1f5f9',
                      borderRadius: 999,
                      padding: 3,
                    }}
                  >
                    {[
                      ['android', 'Android'],
                      ['ios', 'iPhone'],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={platform === key}
                        onClick={() => setPlatform(key)}
                        style={{
                          border: 'none',
                          borderRadius: 999,
                          padding: '6px 14px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          background: platform === key ? 'white' : 'transparent',
                          color: C.ink,
                          boxShadow: platform === key ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <PhonePreview title={f.title} body={f.body} platform={platform} />
                  <div
                    style={{
                      fontSize: 12,
                      color: C.muted,
                      textAlign: 'center',
                      maxWidth: 300,
                    }}
                  >
                    How it looks on a lock screen. Phones cut long text, so put the important part first.
                  </div>
                  {target ? (
                    <div
                      style={{
                        fontSize: 13,
                        color: C.sub,
                        textAlign: 'center',
                      }}
                    >
                      Will reach <strong style={{ color: C.ink }}>{target.people}</strong> people on{' '}
                      <strong style={{ color: C.ink }}>{target.devices}</strong> phones
                      <br />({target.by_platform.android || 0} Android · {target.by_platform.ios || 0} iPhone)
                    </div>
                  ) : null}
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  padding: '14px 22px',
                  borderTop: `1px solid ${C.line}`,
                  flexWrap: 'wrap',
                }}
              >
                <button type="button" className="admin-button secondary" disabled={busy} onClick={() => setEditor(null)}>
                  Cancel
                </button>
                <button type="button" className="admin-button secondary" disabled={busy || !formValid} onClick={onSaveDraft}>
                  Save draft
                </button>
                {f.when === 'later' ? (
                  <button type="button" className="admin-button" disabled={busy || !formValid || !scheduleValid} onClick={onSchedule}>
                    Schedule
                  </button>
                ) : (
                  <button type="button" className="admin-button" disabled={busy || !formValid} onClick={onSendNow}>
                    Send now
                  </button>
                )}
              </div>
            </div>
          </div>
        </Overlay>
      ) : null}

      {/* ---------- details ---------- */}
      {detailId ? (
        <Overlay>
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15,23,42,.45)',
              zIndex: 55,
              display: 'flex',
              justifyContent: 'flex-end',
            }}
            onClick={closeDetail}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Campaign details"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 'min(640px, 100%)',
                maxWidth: '100%',
                boxSizing: 'border-box',
                height: '100%',
                background: '#f8fafc',
                overflowY: 'auto',
                overflowX: 'hidden',
                boxShadow: '-20px 0 40px rgba(15,23,42,.2)',
              }}
            >
              <div
                style={{
                  position: 'sticky',
                  top: 0,
                  background: 'white',
                  borderBottom: `1px solid ${C.line}`,
                  padding: '16px 20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  zIndex: 1,
                }}
              >
                <div style={{ fontWeight: 800, color: C.ink, fontSize: 17 }}>Campaign details</div>
                <button type="button" className="admin-icon-button" aria-label="Close" onClick={closeDetail}>
                  ✕
                </button>
              </div>
              {!detail ? (
                <p style={{ padding: 20, color: C.sub }}>Loading…</p>
              ) : (
                <div style={{ padding: 20, display: 'grid', gap: 16 }}>
                  <div
                    style={{
                      background: 'white',
                      border: `1px solid ${C.line}`,
                      borderRadius: 14,
                      padding: 16,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center',
                        flexWrap: 'wrap',
                      }}
                    >
                      <Badge state={detail.campaign.state} />
                      <span style={{ color: C.muted, fontSize: 12 }}>
                        {AUDIENCE_LABELS[detail.campaign.audience]}
                        {detail.campaign.deeplink
                          ? ` · opens ${deeplinks.find((d) => d.value === detail.campaign.deeplink)?.label || detail.campaign.deeplink}`
                          : ''}
                      </span>
                    </div>
                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: 16,
                        color: C.ink,
                        marginTop: 8,
                      }}
                    >
                      {detail.campaign.title}
                    </div>
                    <div
                      style={{
                        color: C.sub,
                        marginTop: 4,
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {detail.campaign.body}
                    </div>
                    {detail.campaign.scheduled_at ? (
                      <div
                        style={{
                          marginTop: 10,
                          fontSize: 13,
                          color: '#1d4ed8',
                          fontWeight: 700,
                        }}
                      >
                        Scheduled: {fmtZone(new Date(detail.campaign.scheduled_at), 'Europe/London')} UK ·{' '}
                        {fmtZone(new Date(detail.campaign.scheduled_at), 'America/New_York')} New York
                      </div>
                    ) : null}
                  </div>

                  <div style={{ fontWeight: 800, color: C.ink }}>Send history</div>
                  {detail.sends.length === 0 ? <div style={{ color: C.sub }}>Not sent yet.</div> : null}
                  {detail.sends.map((s) => {
                    const notDelivered = s.not_delivered + s.refused;
                    return (
                      <div
                        key={s.id}
                        style={{
                          background: 'white',
                          border: `1px solid ${C.line}`,
                          borderRadius: 14,
                          padding: 16,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 8,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ fontWeight: 800, color: C.ink }}>
                            {MODE_LABELS[s.mode] || s.mode}
                            {s.mode === 'test' && s.test_email ? (
                              <span style={{ fontWeight: 600, color: C.sub }}> to {s.test_email}</span>
                            ) : null}
                          </div>
                          <div style={{ color: C.muted, fontSize: 13 }}>
                            {fmt(s.queued_at, {
                              weekday: 'short',
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                        {s.status === 'queued' || s.status === 'sending' ? (
                          <div
                            style={{
                              marginTop: 10,
                              color: C.warn,
                              fontWeight: 700,
                            }}
                          >
                            Sending…
                          </div>
                        ) : !s.tracked ? (
                          <div
                            style={{
                              marginTop: 10,
                              fontSize: 13,
                              color: C.sub,
                            }}
                          >
                            {s.accepted} accepted by Expo
                            {s.refused ? `, ${s.refused} refused` : ''}. This was sent before delivery tracking was added, so whether phones
                            received it isn’t known.
                            {s.error_summary ? <div style={{ color: C.bad, marginTop: 6 }}>{s.error_summary}</div> : null}
                          </div>
                        ) : (
                          <>
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(4, minmax(0,1fr))',
                                gap: 8,
                                marginTop: 12,
                              }}
                            >
                              {[
                                ['Phones', s.total, C.ink],
                                ['Delivered', s.delivered, C.good],
                                ['Not delivered', notDelivered, notDelivered ? C.bad : C.ink],
                                ['Waiting', s.pending || 0, C.muted],
                              ].map(([label, n, color]) => (
                                <div
                                  key={label}
                                  style={{
                                    background: '#f8fafc',
                                    borderRadius: 10,
                                    padding: '8px 10px',
                                  }}
                                >
                                  <div
                                    style={{
                                      fontSize: 11,
                                      color: C.muted,
                                      fontWeight: 700,
                                      textTransform: 'uppercase',
                                      letterSpacing: '.03em',
                                    }}
                                  >
                                    {label}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 22,
                                      fontWeight: 800,
                                      color,
                                    }}
                                  >
                                    {n}
                                  </div>
                                </div>
                              ))}
                            </div>
                            <div style={{ marginTop: 10 }}>
                              <DeliveryBar send={s} />
                            </div>
                            {s.pending ? (
                              <div
                                style={{
                                  fontSize: 12,
                                  color: C.muted,
                                  marginTop: 6,
                                }}
                              >
                                “Waiting” means Expo accepted it and the phone’s delivery receipt hasn’t arrived yet. That usually takes a
                                few minutes; this page updates by itself.
                              </div>
                            ) : null}
                            {Object.keys(s.by_platform || {}).length ? (
                              <div
                                style={{
                                  display: 'flex',
                                  gap: 14,
                                  marginTop: 10,
                                  fontSize: 13,
                                  color: C.sub,
                                  flexWrap: 'wrap',
                                }}
                              >
                                {Object.entries(s.by_platform).map(([p, st]) => (
                                  <span key={p}>
                                    <strong style={{ color: C.ink }}>{p === 'ios' ? 'iPhone' : p === 'android' ? 'Android' : p}</strong>:{' '}
                                    {st.delivered || 0} delivered
                                    {st.failed ? `, ${st.failed} not delivered` : ''}
                                    {st.accepted ? `, ${st.accepted} waiting` : ''}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                            {s.failure_reasons?.length ? (
                              <div
                                style={{
                                  marginTop: 12,
                                  display: 'grid',
                                  gap: 8,
                                }}
                              >
                                {s.failure_reasons.map((r) => (
                                  <div
                                    key={r.error}
                                    style={{
                                      background: '#fef2f2',
                                      border: '1px solid #fecaca',
                                      borderRadius: 10,
                                      padding: '8px 10px',
                                      fontSize: 13,
                                    }}
                                  >
                                    <strong style={{ color: C.bad }}>
                                      {r.count} × {r.error}
                                    </strong>
                                    <div style={{ color: '#7f1d1d', marginTop: 2 }}>{REASONS[r.error] || 'Not delivered.'}</div>
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  className="admin-button secondary admin-button-small"
                                  style={{ justifySelf: 'start' }}
                                  disabled={busy}
                                  onClick={() => showFailures(s.id)}
                                >
                                  See who didn’t get it
                                </button>
                              </div>
                            ) : null}
                            {failures && failures.sendId === s.id ? (
                              <div className="admin-table-wrap" style={{ marginTop: 10 }}>
                                <table className="admin-table">
                                  <thead>
                                    <tr>
                                      <th style={{ textAlign: 'left' }}>Person</th>
                                      <th style={{ textAlign: 'left' }}>Phone</th>
                                      <th style={{ textAlign: 'left' }}>Reason</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {failures.items.map((x) => (
                                      <tr key={x.id}>
                                        <td>
                                          {x.user_id ? (
                                            <a className="admin-link" href={`/admin/users/${x.user_id}`}>
                                              {x.name || x.email || `User ${x.user_id}`}
                                            </a>
                                          ) : (
                                            '–'
                                          )}
                                        </td>
                                        <td>
                                          {x.platform === 'ios' ? 'iPhone' : x.platform === 'android' ? 'Android' : x.platform || '–'}
                                        </td>
                                        <td title={x.message || ''}>{x.error}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    );
                  })}

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {detail.campaign.state !== 'archived' ? (
                      <button
                        type="button"
                        className="admin-button secondary"
                        disabled={busy}
                        onClick={() => setArchived(detail.campaign, true).then(() => loadDetail(detailId))}
                      >
                        Archive
                      </button>
                    ) : null}
                    <button type="button" className="admin-button danger" disabled={busy} onClick={() => remove(detail.campaign)}>
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Overlay>
      ) : null}

      <style>{`
        @media (max-width: 820px) {
          .push-editor-grid { grid-template-columns: 1fr !important; }
          .push-row { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
