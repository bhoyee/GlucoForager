'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';

const STATUS_BADGE = {
  planned: ['Planned', 'info'],
  reserve: ['Reserve', 'secondary'],
  drafting: ['Writing…', 'warning'],
  drafted: ['Draft ready', 'success'],
  skipped: ['Skipped', 'secondary'],
  failed: ['Failed', 'danger'],
};

const fmtDay = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '';

function Signals({ s }) {
  const bits = [];
  if (s.search_console) {
    const { name, clicks, impressions, position } = s.search_console;
    bits.push(`Existing site performance for ${name} (${clicks} clicks, ${impressions} impressions, position ${position})`);
  }
  if (s.countries?.length) bits.push(s.countries.map((c) => (c === 'gb' ? 'UK' : c.toUpperCase())).join(' + '));
  if (s.engines?.length) bits.push(s.engines.map((e) => e[0].toUpperCase() + e.slice(1)).join(' + ') + ' discovery');
  if (s.bing_volume) bits.push(`~${Number(s.bing_volume).toLocaleString()} Bing searches / 4 wks`);
  for (const [market, volume] of Object.entries(s.google_monthly_searches || {})) {
    bits.push(`~${volume.toLocaleString()} Google searches / month (${market})`);
  }
  if (s.trend && s.trend >= 1.1) bits.push(`rising ${Math.round((s.trend - 1) * 100)}%`);
  if (s.recipe_matches) bits.push(`${s.recipe_matches} potential recipe matches`);
  if (s.seasonal) bits.push('seasonal');
  return <div style={{ color: '#6b7280', fontSize: 13 }}>{bits.join(' · ')}</div>;
}

function Opportunity({ value }) {
  if (!value) return null;
  const { score, provisional, points, recommendation, existing_page: existingPage } = value;
  return (
    <div style={{ margin: '8px 0', fontSize: 13 }}>
      <strong>{score == null ? 'Opportunity score pending Google data' : `Opportunity score ${score}/100`}</strong>
      {score != null && provisional ? <span> · Partial Google data</span> : null}
      <div>{recommendation}</div>
      {existingPage ? <Link href={`/admin/blog/${existingPage.id}`}>{existingPage.title}</Link> : null}
      {score != null ? (
        <details>
          <summary>How this was scored</summary>
          <div>Google demand {points.google}/40 · Site visibility {points.site}/30 · Position opportunity {points.position}/10 · Fit with GlucoForager {points.fit}/20</div>
          <div>This score helps prioritise editorial work. Missing signals earn zero points.</div>
        </details>
      ) : null}
    </div>
  );
}

export default function BlogAutopilotPage() {
  const router = useRouter();
  const token = useMemo(() => (typeof window === 'undefined' ? null : localStorage.getItem('adminToken')), []);
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [page, setPage] = useState(1);
  const request = useRef(0);

  const call = useCallback(
    async (path, options = {}) => {
      const res = await fetch(`${API_URL}/api/admin/blog/autopilot${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        },
      });
      if (res.status === 401) {
        localStorage.removeItem('adminToken');
        router.push('/admin');
        throw new Error('Signed out');
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body?.detail === 'string' ? body.detail : 'Request failed.');
      return body;
    },
    [router, token],
  );

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const result = await call(`?page=${page}`);
      if (id === request.current) setData(result);
    } catch (e) {
      if (id === request.current) setMessage(e.message);
    }
  }, [call, page]);

  useEffect(() => {
    if (!token) {
      router.push('/admin');
      return;
    }
    load();
  }, [token, router, load]);

  // While research or a draft is running, refresh every 20 seconds.
  const busy = data?.planning || data?.drafting;
  useEffect(() => {
    if (!busy) return undefined;
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, [busy, load]);

  const act = async (id, path, body, okMessage) => {
    setBusyId(id);
    setMessage('');
    try {
      const requestBody = body instanceof FormData ? body : body ? JSON.stringify(body) : undefined;
      const res = await call(path, { method: 'POST', body: requestBody });
      setMessage(res?.note || okMessage);
      if (id === 'plan' || id === 'replan') setPage(1);
      await load();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const importSearchConsole = (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    act('search-console', '/search-console', body, 'Search Console export imported.');
    form.reset();
  };

  const weeks = useMemo(() => {
    const groups = {};
    for (const t of data?.topics || []) {
      if (!groups[t.week_of]) groups[t.week_of] = [];
      groups[t.week_of].push(t);
    }
    return Object.entries(groups);
  }, [data]);

  return (
    <div className="admin-card">
      <div className="admin-recipes-header">
        <h2 className="admin-title">Blog Autopilot</h2>
        <p className="admin-subtitle">
          Each Sunday evening, Autopilot uses US and UK autocomplete suggestions and available Google and Bing volume estimates to
          plan recipe and meal-planning topics. {data?.daily_drafts ? 'Drafts can be written daily at 6am UK time.' :
            'Drafts can be written at 6am UK time on Monday, Wednesday and Friday.'} You publish approved drafts in the blog editor.
        </p>
      </div>

      {message ? <div className="admin-message">{message}</div> : null}

      {data ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '12px 0 18px' }}>
          <label title="Controls automatic planning and drafting. Manual actions remain available.">
            <input
              type="checkbox"
              checked={!!data.enabled}
              disabled={!!busyId}
              onChange={(event) => act('automatic-schedule', '/schedule', { enabled: event.target.checked }, 'Automatic schedule saved.')}
            />{' '}
            Automatic schedule
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!data.daily_drafts}
              disabled={!!busyId || data.planning}
              onChange={(event) => act('schedule', '/draft-schedule', { enabled: event.target.checked }, 'Draft frequency saved.')}
            />{' '}
            Daily drafts
          </label>
          <span className={`admin-badge ${data.bing_configured ? 'success' : 'warning'}`}>
            {data.bing_configured ? 'Bing search volume connected' : 'Bing search volume unavailable'}
          </span>
          <span className={`admin-badge ${data.google_volume_configured ? 'success' : 'warning'}`}>
            {data.google_volume_configured ? 'Google volume credentials configured' : 'Google volume needs setup'}
          </span>
          <span className={`admin-badge ${data.ai_configured ? 'success' : 'warning'}`}>{data.ai_configured ? 'AI ready' : 'AI key missing'}</span>
          {data.planning ? <span className="admin-badge warning">Researching… (about 10 min)</span> : null}
          <span style={{ flex: 1 }} />
          <button
            type="button"
            className="admin-button secondary"
            onClick={() => act('google-volume', '/google-volume', { topic_ids: data.topics.map((topic) => topic.id) }, 'Google search volumes refreshed.')}
            disabled={!!busyId || !data.google_volume_configured || !data.topics.length}
          >
            Refresh Google volumes
          </button>
          <button
            type="button"
            className="admin-button info"
            onClick={() => act('plan', '/plan', { force: false }, 'Research started.')}
            disabled={!!busyId || data.planning}
          >
            Plan this week now
          </button>
          <button
            type="button"
            className="admin-button secondary"
            onClick={() => act('replan', '/plan', { force: true }, 'Re-planning started.')}
            disabled={!!busyId || data.planning}
          >
            Re-plan unwritten topics
          </button>
        </div>
      ) : (
        <p>Loading…</p>
      )}

      {data?.search_console ? (
        <section style={{ marginBottom: 24 }}>
          <h3>Google Search Console</h3>
          <p>
            {data.search_console.imported_at
              ? `${data.search_console.query_count.toLocaleString()} queries in the latest imported report. Re-plan unwritten topics to use it now.`
              : 'Import the sitewide Search results CSV ZIP to use its queries in the next plan.'}
          </p>
          <form onSubmit={importSearchConsole} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input aria-label="Search Console CSV ZIP" type="file" name="file" accept=".zip,application/zip" required />
            <button type="submit" className="admin-button secondary" disabled={!!busyId || data.planning}>
              Import report
            </button>
          </form>
          {data.search_console.refreshes.length ? (
            <div className="admin-table-wrap">
              <h4>Existing pages to review</h4>
              <table className="admin-table">
                <thead>
                  <tr><th>Page</th><th>Impressions</th><th>Clicks</th><th>CTR</th><th>Position</th></tr>
                </thead>
                <tbody>
                  {data.search_console.refreshes.map((row) => (
                    <tr key={row.name}>
                      <td><a href={row.name} target="_blank" rel="noreferrer">{new URL(row.name).pathname}</a></td>
                      <td>{row.impressions.toLocaleString()}</td>
                      <td>{row.clicks.toLocaleString()}</td>
                      <td>{row.ctr}%</td>
                      <td>{row.position}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {data && weeks.length === 0 ? (
        <p style={{ color: '#6b7280' }}>No topics yet. The first plan arrives on Sunday evening, or click “Plan this week now”.</p>
      ) : null}

      {weeks.map(([week, topics]) => (
        <section key={week} style={{ marginBottom: 28 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px' }}>Week of {fmtDay(week)}</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th style={{ width: 110 }}>Day</th>
                  <th>Topic</th>
                  <th style={{ width: 120 }}>Status</th>
                  <th style={{ width: 210 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {topics.map((t) => {
                  const [label, tone] = STATUS_BADGE[t.status] || [t.status, 'secondary'];
                  const open = ['planned', 'reserve', 'failed'].includes(t.status);
                  return (
                    <tr key={t.id} style={t.status === 'skipped' ? { opacity: 0.55 } : undefined}>
                      <td>{t.planned_for ? fmtDay(t.planned_for) : '—'}</td>
                      <td>
                        <strong>{t.post?.title || t.title_idea || t.keyword}</strong>
                        <div style={{ color: '#0f766e', fontSize: 13 }}>Keyword: {t.keyword}</div>
                        <Opportunity value={t.opportunity} />
                        <Signals s={t.signals || {}} />
                        <div style={{ fontSize: 13 }}>
                          {['US', 'GB'].map((region) => (
                            <a key={region} style={{ marginRight: 8 }}
                              href={`https://trends.google.com/trends/explore?date=today%203-m&geo=${region}&q=${encodeURIComponent(t.keyword)}`}
                              target="_blank" rel="noreferrer">
                              Trends {region === 'GB' ? 'UK' : region}
                            </a>
                          ))}
                        </div>
                        {t.reason ? <div style={{ fontSize: 13, marginTop: 4 }}>{t.reason}</div> : null}
                        {t.angle ? <div style={{ fontSize: 13, marginTop: 4 }}>{t.angle}</div> : null}
                        {t.signals?.checks?.length ? (
                          <div style={{ fontSize: 13, color: '#92400e', marginTop: 4 }}>Check: {t.signals.checks.join(' · ')}</div>
                        ) : null}
                        {t.error ? <div style={{ fontSize: 13, color: '#b91c1c', marginTop: 4 }}>{t.error}</div> : null}
                      </td>
                      <td>
                        <span className={`admin-badge ${tone}`}>{label}</span>
                        {t.post ? <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>Post: {t.post.status}</div> : null}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {t.post ? (
                            <Link className="admin-button info" href={`/admin/blog/${t.post.id}`}>
                              Review draft
                            </Link>
                          ) : null}
                          {open ? (
                            <button
                              type="button"
                              className="admin-button"
                              disabled={!!busyId}
                              onClick={() => act(t.id, `/topics/${t.id}/draft`, null, 'Drafting started.')}
                            >
                              {t.status === 'failed' ? 'Retry' : 'Draft now'}
                            </button>
                          ) : null}
                          {t.status === 'planned' ? (
                            <button
                              type="button"
                              className="admin-button secondary"
                              disabled={!!busyId}
                              onClick={() => act(t.id, `/topics/${t.id}/swap`, null, 'Swapped for the best reserve.')}
                            >
                              Swap
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {data?.page_count > 1 ? (
        <nav aria-label="Topic history pages" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="admin-button secondary" disabled={data.page <= 1 || !!busyId}
            onClick={() => setPage(data.page - 1)}>Previous</button>
          <span aria-live="polite">Page {data.page} of {data.page_count} · {data.total} topics</span>
          <button type="button" className="admin-button secondary" disabled={data.page >= data.page_count || !!busyId}
            onClick={() => setPage(data.page + 1)}>Next</button>
        </nav>
      ) : null}
    </div>
  );
}
