'use client';

import { useEffect, useState } from 'react';

const PAGE_SIZE = 25;
const LISTS = [
  { key: 'all', label: 'Everyone' },
  { key: 'clicked', label: 'Clicked' },
  { key: 'opened', label: 'Opened' },
  { key: 'not_opened', label: 'Not opened' },
  { key: 'failed', label: 'Bounced' },
  { key: 'unsubscribed', label: 'Unsubscribed' },
  { key: 'waiting', label: 'Waiting' },
];

const when = (value) =>
  value ? new Date(value).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '--';

const times = (count) => (count > 1 ? `${count} times` : '');

// "www.glucoforager.com/blog/x" reads better than the full address.
const shortLink = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

function statusOf(person) {
  if (!person.sent_at) return { label: 'Waiting', tone: 'warning' };
  if (person.failed_at) return { label: 'Bounced', tone: 'danger' };
  if (person.complained_at) return { label: 'Marked as spam', tone: 'danger' };
  if (person.unsubscribed_at) return { label: 'Unsubscribed', tone: 'warning' };
  if (person.clicked_at) return { label: 'Clicked', tone: 'success' };
  if (person.opened_at) return { label: 'Opened', tone: 'info' };
  if (person.delivered_at) return { label: 'Delivered', tone: 'secondary' };
  return { label: 'Sent', tone: 'secondary' };
}

// The people behind one email: who opened it, who clicked, and which links.
export default function RecipientsPanel({ campaignId, show, onShow, request }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setPage(1);
  }, [campaignId, show]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setError('');
      try {
        const params = new URLSearchParams({ show, page: String(page), page_size: String(PAGE_SIZE) });
        if (search.trim()) params.set('q', search.trim());
        const body = await request(`/${campaignId}/recipients?${params}`);
        if (active && body) setData(body);
      } catch (failure) {
        if (active) setError(failure.message || 'Failed to load people.');
      }
    }, search ? 250 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [campaignId, show, page, search, request]);

  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));

  return (
    <div className="admin-perf-panel">
      <div className="admin-perf-panel-bar">
        <div className="admin-perf-filter" role="group" aria-label="Show people who">
          {LISTS.map((list) => (
            <button
              key={list.key}
              type="button"
              className={show === list.key ? 'is-active' : ''}
              aria-pressed={show === list.key}
              onClick={() => onShow(list.key)}
            >
              {list.label}
              {data ? <span>{data.counts[list.key]}</span> : null}
            </button>
          ))}
        </div>
        <input
          className="admin-search-input"
          placeholder="Find a person..."
          aria-label="Find a person"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {error ? <div className="admin-message admin-message-error">{error}</div> : null}

      {!data && !error ? <p className="admin-loading">Loading people...</p> : null}

      {data ? (
        <>
          <table className="admin-perf-people-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Status</th>
                <th>Opened</th>
                <th>Clicked</th>
                <th>Links clicked</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="admin-empty">
                    Nobody in this list.
                  </td>
                </tr>
              ) : (
                data.items.map((person) => {
                  const status = statusOf(person);
                  return (
                    <tr key={person.id}>
                      <td>
                        {person.name ? <strong>{person.name}</strong> : null}
                        <span>{person.email}</span>
                      </td>
                      <td>
                        <span className={`admin-badge ${status.tone}`}>
                          {status.label}
                        </span>
                        {person.failure_reason ? <small>{person.failure_reason}</small> : null}
                      </td>
                      <td>
                        {when(person.opened_at)}
                        <small>{times(person.open_count)}</small>
                      </td>
                      <td>
                        {when(person.clicked_at)}
                        <small>{times(person.click_count)}</small>
                      </td>
                      <td>
                        {person.links.length
                          ? person.links.map((link) => (
                              <a key={link.url} href={link.url} target="_blank" rel="noreferrer" title={link.url}>
                                {shortLink(link.url)}
                              </a>
                            ))
                          : '--'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {totalPages > 1 ? (
            <div className="admin-pagination" style={{ marginTop: 12 }}>
              <button type="button" className="admin-pagination-button" onClick={() => setPage(page - 1)} disabled={page === 1}>
                Prev
              </button>
              <span className="admin-pagination-info">
                Page {page} of {totalPages} ({data.total} people)
              </span>
              <button type="button" className="admin-pagination-button" onClick={() => setPage(page + 1)} disabled={page >= totalPages}>
                Next
              </button>
            </div>
          ) : null}

          {data.top_links.length ? (
            <div className="admin-perf-links">
              <strong>Most clicked links</strong>
              <ol>
                {data.top_links.map((link) => (
                  <li key={link.url}>
                    <a href={link.url} target="_blank" rel="noreferrer">
                      {shortLink(link.url)}
                    </a>
                    <span>
                      {link.people} {link.people === 1 ? 'person' : 'people'}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
