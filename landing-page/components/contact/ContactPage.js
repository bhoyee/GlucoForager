'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Header from '../Header';
import Footer from '../Footer';
import { Arrow, Disclaimer } from '../home/parts';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';
const MAX_MESSAGE = 5000;
const MIN_MESSAGE = 10;

const TOPICS = [
  { value: 'support', label: 'Help with the app' },
  { value: 'account', label: 'My account or Premium' },
  { value: 'feedback', label: 'Feedback or an idea' },
  { value: 'partnership', label: 'Partnerships' },
  { value: 'press', label: 'Press and media' },
  { value: 'other', label: 'Something else' },
];

const QUICK = [
  { href: '/#faq', title: 'Common questions', text: 'How scans work, your data, free uses and more.' },
  { href: '/terms#billing', title: 'Cancel Premium', text: 'Step-by-step for iPhone and Android.' },
  { href: '/privacy-policy#delete', title: 'Delete your account', text: 'You can do it yourself in the app in seconds.' },
];

const EMPTY = { name: '', email: '', subject: '', message: '', website: '' };

const inputCls =
  'w-full rounded-xl border border-[#D5DFDF] bg-white px-4 py-3 text-[15px] text-[#0E2A2D] placeholder:text-[#9AACAE] outline-none transition focus:border-[#1B7F74] focus:ring-4 focus:ring-[#1B7F74]/10';

function Label({ htmlFor, children, hint }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between text-sm font-semibold text-[#0E2A2D]">
      <span>{children}</span>
      {hint ? <span className="text-xs font-normal text-[#8AA0A3]">{hint}</span> : null}
    </label>
  );
}

async function fetchToken() {
  const r = await fetch(`${API_URL}/api/contact/token`, { cache: 'no-store' });
  if (!r.ok) throw new Error('token');
  const data = await r.json();
  return data.token;
}

export default function ContactPage() {
  const [form, setForm] = useState(EMPTY);
  const [token, setToken] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | sending | sent
  const [error, setError] = useState('');
  const [sentName, setSentName] = useState('');
  const messageRef = useRef(null);

  useEffect(() => {
    fetchToken()
      .then(setToken)
      .catch(() => {});
  }, []);

  const set = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    if (error) setError('');
  };

  const length = form.message.trim().length;

  const submit = async (e) => {
    e.preventDefault();
    if (status === 'sending') return;
    if (length < MIN_MESSAGE) {
      setError('Please tell us a little more in your message.');
      messageRef.current?.focus();
      return;
    }
    setStatus('sending');
    setError('');
    try {
      const formToken = token || (await fetchToken());
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const r = await fetch(`${API_URL}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ ...form, token: formToken }),
      });
      clearTimeout(timer);
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(typeof data?.detail === 'string' ? data.detail : 'Something went wrong. Please try again.');
        setStatus('idle');
        return;
      }
      setSentName(form.name.trim().split(/\s+/)[0] || '');
      setForm(EMPTY);
      setStatus('sent');
      fetchToken()
        .then(setToken)
        .catch(() => setToken(null));
    } catch {
      setError('We couldn’t reach our server. Please check your connection and try again, or email hello@glucoforager.com.');
      setStatus('idle');
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#0E2A2D]">
      <Header />
      <main className="pt-20">
        <section className="relative overflow-hidden bg-gradient-to-br from-[#0B3B3C] via-[#0F5552] to-[#1B7F74] text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#5FD1B8]/20 blur-3xl"
          />
          <div className="container relative mx-auto px-4 py-12 md:py-16">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#9FE3D3]">Contact</p>
            <h1 className="mb-4 text-[2.4rem] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[3.2rem]">We’re here to help.</h1>
            <p className="max-w-2xl text-[17px] leading-relaxed text-white/80">
              Questions about the app, your account or Premium? Send us a message and a member of our team will get back to you, usually
              within 24 hours.
            </p>
          </div>
        </section>
        <div className="container mx-auto space-y-8 px-4 pt-10">
          <div className="grid gap-8 lg:grid-cols-[1fr_1.5fr]">
            {/* LEFT: quick answers + details */}
            <aside className="order-2 space-y-6 lg:order-1">
              <div>
                <h2 className="mb-3 text-lg font-bold tracking-tight">Quick answers</h2>
                <div className="space-y-3">
                  {QUICK.map((q) => (
                    <Link
                      key={q.href}
                      href={q.href}
                      className="group flex items-center justify-between gap-4 rounded-2xl border border-[#E6ECEC] p-4 transition hover:border-[#1B7F74]"
                    >
                      <span>
                        <span className="block font-semibold">{q.title}</span>
                        <span className="block text-sm text-[#4A5F62]">{q.text}</span>
                      </span>
                      <span className="text-[#1B7F74] transition group-hover:translate-x-1">
                        <Arrow />
                      </span>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="rounded-[24px] bg-[#F3F7F6] p-6">
                <h2 className="mb-4 text-lg font-bold tracking-tight">Other ways to reach us</h2>
                <dl className="space-y-4 text-sm">
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8AA0A3]">Email</dt>
                    <dd className="mt-1">
                      <a href="mailto:hello@glucoforager.com" className="font-semibold text-[#1B7F74] hover:underline">
                        hello@glucoforager.com
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8AA0A3]">Support hours</dt>
                    <dd className="mt-1 text-[#3D5255]">Monday to Friday, 9am to 6pm. Weekend replies may be slower.</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8AA0A3]">Press and partnerships</dt>
                    <dd className="mt-1 text-[#3D5255]">Use the form and choose the right topic so it reaches the right person.</dd>
                  </div>
                </dl>
              </div>
            </aside>

            {/* RIGHT: form */}
            <section
              aria-labelledby="form-title"
              className="order-1 rounded-[28px] border border-[#E6ECEC] p-6 shadow-[0_1px_2px_rgba(14,42,45,0.04)] sm:p-8 lg:order-2"
            >
              {status === 'sent' ? (
                <div className="flex min-h-[460px] flex-col items-center justify-center text-center" role="status">
                  <span className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#E3F4EE] text-[#1B7F74]">
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <h2 className="mb-2 text-2xl font-bold tracking-tight">Thanks{sentName ? `, ${sentName}` : ''}. Message received.</h2>
                  <p className="mb-6 max-w-sm text-[15px] leading-relaxed text-[#4A5F62]">
                    We’ll reply to your email, usually within 24 hours. If you don’t see it, please check your spam folder.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStatus('idle')}
                    className="rounded-full border border-[#D5DFDF] px-5 py-2.5 text-sm font-semibold hover:border-[#1B7F74] hover:text-[#1B7F74]"
                  >
                    Send another message
                  </button>
                </div>
              ) : (
                <form onSubmit={submit} noValidate={false} className="space-y-5">
                  <div>
                    <h2 id="form-title" className="text-2xl font-bold tracking-tight">
                      Send us a message
                    </h2>
                    <p className="mt-1 text-sm text-[#4A5F62]">All fields are required.</p>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="c-name">Your name</Label>
                      <input
                        id="c-name"
                        required
                        maxLength={120}
                        autoComplete="name"
                        value={form.name}
                        onChange={set('name')}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <Label htmlFor="c-email">Email address</Label>
                      <input
                        id="c-email"
                        type="email"
                        required
                        maxLength={254}
                        autoComplete="email"
                        value={form.email}
                        onChange={set('email')}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="c-topic">What’s it about?</Label>
                    <select
                      id="c-topic"
                      required
                      value={form.subject}
                      onChange={set('subject')}
                      className={`${inputCls} appearance-none bg-[length:16px] bg-[right_1rem_center] bg-no-repeat pr-10`}
                      style={{
                        backgroundImage:
                          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='%234A5F62' stroke-width='2'%3E%3Cpath d='M5 8l5 5 5-5'/%3E%3C/svg%3E\")",
                      }}
                    >
                      <option value="" disabled>
                        Choose a topic
                      </option>
                      {TOPICS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="c-message" hint={`${form.message.length.toLocaleString()} / ${MAX_MESSAGE.toLocaleString()}`}>
                      Your message
                    </Label>
                    <textarea
                      id="c-message"
                      ref={messageRef}
                      required
                      rows={10}
                      maxLength={MAX_MESSAGE}
                      value={form.message}
                      onChange={set('message')}
                      placeholder="Tell us what’s happening. If it’s about the app, it helps to mention your phone (iPhone or Android) and what you were trying to do."
                      className={`${inputCls} min-h-[260px] resize-y leading-relaxed`}
                    />
                  </div>

                  {/* Honeypot: hidden from people, tempting to bots. */}
                  <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                    <label htmlFor="c-website">Website</label>
                    <input id="c-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
                  </div>

                  {error ? (
                    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                      {error}
                    </p>
                  ) : null}

                  <div className="flex flex-col-reverse items-start justify-between gap-4 border-t border-[#EEF2F2] pt-5 sm:flex-row sm:items-center">
                    <p className="max-w-sm text-xs leading-relaxed text-[#8AA0A3]">
                      We’ll only use your details to reply to you. See our{' '}
                      <Link href="/privacy-policy" className="underline hover:text-[#1B7F74]">
                        Privacy Policy
                      </Link>
                      .
                    </p>
                    <button
                      type="submit"
                      disabled={status === 'sending'}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1B7F74] px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-[#156A61] disabled:cursor-wait disabled:opacity-70 sm:w-auto"
                    >
                      {status === 'sending' ? 'Sending…' : 'Send message'}
                      {status === 'sending' ? null : <Arrow />}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        </div>
        <Disclaimer />
      </main>
      <Footer />
    </div>
  );
}
