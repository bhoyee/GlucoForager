'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';

// How the emails about this post did. Hidden until one has been sent.
export default function PostEmailStats({ postId, token }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    if (!token || !postId) return undefined;
    let active = true;
    fetch(`${API_URL}/api/admin/blog/posts/${postId}/email-stats`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => active && Array.isArray(data?.items) && setItems(data.items))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [postId, token]);

  if (!items.length) return null;
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 mt-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h3 className="text-base font-extrabold text-gray-900">Email results</h3>
        <Link className="admin-link" href="/admin/email-performance">
          See who opened and clicked
        </Link>
      </div>
      {items.map((item) => (
        <p key={item.id} className="admin-subtitle" style={{ marginTop: 8 }}>
          <strong>{item.kind === 'blog_all_users' ? 'All users' : 'Newsletter subscribers'}:</strong> {item.sent} sent
          {item.waiting ? ` (${item.waiting} waiting)` : ''}{' '}
          &middot; {item.delivered} delivered &middot; {item.opened} opened ({item.open_rate}%) &middot; {item.clicked}{' '}
          clicked ({item.click_rate}%)
        </p>
      ))}
    </div>
  );
}
