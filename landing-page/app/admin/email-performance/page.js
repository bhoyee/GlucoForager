'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import RecipientsPanel from './RecipientsPanel';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';
const PAGE_SIZE = 20;

const SOURCES = [
  { key: '', label: 'All' },
  { key: 'blog', label: 'Blog' },
  { key: 'newsletter', label: 'Newsletter' },
  { key: 'user_email', label: 'User emails' },
];

const KIND_LABELS = {
  blog_newsletter: 'Blog to subscribers',
  blog_all_users: 'Blog to all users',
  newsletter: 'Newsletter',
  user_email: 'User email',
};

const RANGES = [
  { key: 30, label: 'Last 30 days' },
  { key: 90, label: 'Last 90 days' },
  { key: 365, label: 'Last 12 months' },
  { key: 0, label: 'All time' },
];

function Stat({ label, value, detail }) {
  return (
    <div className="admin-perf-stat">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

// A figure that opens the list of the people behind it.
function PeopleButton({ value, rate, label, onClick }) {
  if (!value) return <span className="admin-perf-zero">0</span>;
  return (
    <button type="button" className="admin-perf-people" onClick={onClick} aria-label={`See who: ${label}`}>
      {value}
      {typeof rate === 'number' ? <small>{rate}%</small> : null}
    </button>
  );
}

export default function AdminEmailPerformancePage() {
  const router = useRouter();
  const token = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('adminToken');
  }, []);

  const [source, setSource] = useState('');
  const [days, setDays] = useState(90);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState('');
  // Which email is expanded, and which of its lists (all, opened, clicked...) is showing.
  const [open, setOpen] = useState(null);

  const request = useCallback(
    async (path) => {
      const response = await fetch(`${API_URL}/api/admin/email-performance${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        localStorage.removeItem('adminToken');
        router.push('/admin');
        return null;
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body?.detail === 'string' ? body.detail : 'Request failed.');
      return body;
    },
    [token, router]
  );

  useEffect(() => {
    if (!token) {
      router.push('/admin');
      return undefined;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setIsLoading(true);
      setMessage('');
      try {
        const params = new URLSearchParams({ days: String(days), page: String(page), page_size: String(PAGE_SIZE) });
        if (source) params.set('source', source);
        if (search.trim()) params.set('q', search.trim());
        const body = await request(`?${params}`);
        if (active && body) setData(body);
      } catch (error) {
        if (active) setMessage(error.message || 'Failed to load email performance.');
      } finally {
        if (active) setIsLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [token, source, days, search, page, request, router]);

  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
    setOpen(null);
  };

  const toggle = (id, show = 'all') =>
    setOpen((current) => (current?.id === id && current.show === show ? null : { id, show }));

  const items = data?.items || [];
  const totals = data?.totals || {};
  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));

  return (
    <div className="admin-card">
      <h2 className="admin-title">Email performance</h2>
      <p className="admin-subtitle">
        Who received, opened and clicked your blog, newsletter and user emails. Click any number to see the people.
      </p>

      <div className="admin-toolbar" style={{ marginTop: 16 }}>
        <div className="admin-perf-filter" role="group" aria-label="Email type">
          {SOURCES.map((option) => (
            <button
              key={option.key}
              type="button"
              className={source === option.key ? 'is-active' : ''}
              aria-pressed={source === option.key}
              onClick={() => change(setSource)(option.key)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <input
          className="admin-search-input"
          placeholder="Search subject..."
          aria-label="Search subject"
          value={search}
          onChange={(e) => change(setSearch)(e.target.value)}
        />
        <select
          className="admin-sort-select"
          aria-label="Period"
          value={days}
          onChange={(e) => change(setDays)(Number(e.target.value))}
        >
          {RANGES.map((range) => (
            <option key={range.key} value={range.key}>
              {range.label}
            </option>
          ))}
        </select>
      </div>

      <div className="admin-perf-stats">
        <Stat
          label="Sent"
          value={totals.sent ?? '--'}
          detail={totals.waiting ? `${totals.waiting} more waiting` : `${data?.total ?? 0} email${data?.total === 1 ? '' : 's'}`}
        />
        <Stat label="Delivered" value={totals.delivered ?? '--'} detail={`${totals.failed || 0} bounced or failed`} />
        <Stat label="Clicked" value={totals.clicked ?? '--'} detail={`${totals.click_rate || 0}% of people reached`} />
        <Stat label="Opened" value={totals.opened ?? '--'} detail={`About ${totals.open_rate || 0}% of people reached`} />
        <Stat label="Unsubscribed" value={totals.unsubscribed ?? '--'} detail={`${totals.complained || 0} marked as spam`} />
      </div>
      <p className="admin-help">
        Clicks are the most reliable figure. Opens are approximate: some mail apps open emails automatically, and some
        people block images.
      </p>

      {totals.waiting ? (
        <div className="admin-perf-queue">
          <strong>{totals.waiting} waiting.</strong> Up to {data.daily_limit} campaign emails go out each day (
          {data.sent_today} so far today). The rest continue automatically each afternoon, UK time.
        </div>
      ) : null}

      {message ? <div className="admin-message admin-message-error">{message}</div> : null}

      {isLoading && !data ? (
        <p className="admin-loading">Loading email performance...</p>
      ) : (
        <div className="admin-table-wrap" style={{ marginTop: 14 }}>
          <table className="admin-table admin-perf-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Sent</th>
                <th>Delivered</th>
                <th>Opened</th>
                <th>Clicked</th>
                <th>Bounced</th>
                <th>Unsubscribed</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="admin-empty">
                    No emails to show yet. Figures are recorded for emails sent from now on.
                  </td>
                </tr>
              ) : (
                items.map((row) => {
                  const isOpen = open?.id === row.id;
                  return (
                    <Fragment key={row.id}>
                      <tr className={isOpen ? 'is-open' : ''}>
                        <td>
                          <button
                            type="button"
                            className="admin-perf-toggle"
                            aria-expanded={isOpen}
                            onClick={() => (isOpen ? setOpen(null) : toggle(row.id))}
                          >
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="m9 6 6 6-6 6" />
                            </svg>
                            <span>
                              <strong>{row.subject}</strong>
                              <small>
                                {KIND_LABELS[row.kind] || row.kind}
                                {row.mode === 'single' ? ' (one person)' : ''} &middot;{' '}
                                {row.sent_at
                                  ? new Date(row.sent_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
                                  : '--'}
                              </small>
                            </span>
                          </button>
                        </td>
                        <td>
                          {row.sent}
                          {row.waiting ? (
                            <button type="button" className="admin-perf-waiting" onClick={() => toggle(row.id, 'waiting')}>
                              {row.waiting} waiting
                            </button>
                          ) : null}
                        </td>
                        <td>{row.delivered}</td>
                        <td>
                          <PeopleButton value={row.opened} rate={row.open_rate} label="opened" onClick={() => toggle(row.id, 'opened')} />
                        </td>
                        <td>
                          <PeopleButton value={row.clicked} rate={row.click_rate} label="clicked" onClick={() => toggle(row.id, 'clicked')} />
                        </td>
                        <td>
                          <PeopleButton value={row.failed} label="bounced" onClick={() => toggle(row.id, 'failed')} />
                        </td>
                        <td>
                          <PeopleButton value={row.unsubscribed} label="unsubscribed" onClick={() => toggle(row.id, 'unsubscribed')} />
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="admin-perf-detail">
                          <td colSpan={7}>
                            <RecipientsPanel
                              campaignId={row.id}
                              show={open.show}
                              onShow={(show) => setOpen({ id: row.id, show })}
                              request={request}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 ? (
        <div className="admin-pagination" style={{ marginTop: 16 }}>
          <button type="button" className="admin-pagination-button" onClick={() => setPage(page - 1)} disabled={page === 1}>
            Prev
          </button>
          <span className="admin-pagination-info">
            Page {page} of {totalPages} ({data.total} emails)
          </span>
          <button type="button" className="admin-pagination-button" onClick={() => setPage(page + 1)} disabled={page >= totalPages}>
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}
