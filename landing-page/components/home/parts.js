'use client';

import Image from 'next/image';
import Link from 'next/link';

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.glucoforager.com').replace(/\/+$/, '');
export const IOS_URL = process.env.NEXT_PUBLIC_IOS_APP_STORE_URL || 'https://apps.apple.com/us/app/glucoforager/id6758808427';
export const ANDROID_URL =
  process.env.NEXT_PUBLIC_ANDROID_PLAY_STORE_URL || 'https://play.google.com/store/apps/details?id=com.glucoforager.app';

export const INK = 'text-[#0E2A2D]';

/* ---------- small pieces ---------- */

export function Phone({ src, alt, className = '', priority = false }) {
  return (
    <div className={`rounded-[2.4rem] bg-[#0E2A2D] p-[7px] shadow-[0_24px_50px_-18px_rgba(14,42,45,0.45)] ${className}`}>
      <div className="relative overflow-hidden rounded-[2rem] bg-white" style={{ aspectRatio: '585 / 1266' }}>
        <Image src={src} alt={alt} fill sizes="(max-width: 768px) 60vw, 300px" className="object-cover object-top" priority={priority} />
      </div>
    </div>
  );
}

export function Sticker({ children, className = '' }) {
  return (
    <div
      className={`absolute rounded-2xl bg-white px-3.5 py-2.5 text-[13px] font-semibold leading-tight text-[#0E2A2D] shadow-lg ${className}`}
    >
      {children}
    </div>
  );
}

export function StoreBadges({ dark = true }) {
  const base = dark ? 'bg-[#0E2A2D] text-white hover:bg-black' : 'bg-white text-[#0E2A2D] hover:bg-gray-50';
  return (
    <div className="flex flex-wrap gap-3">
      <a
        href={IOS_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-2.5 rounded-xl px-4 py-2.5 transition ${base}`}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
          <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.72-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.67-2.14.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.31-.89-2.33-3.55zM14.17 6.13c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.58-2.57 1.32-.56.65-1.06 1.69-.93 2.69.98.08 1.98-.5 2.59-1.23z" />
        </svg>
        <span className="text-left leading-none">
          <span className="block text-[10px] opacity-80">Download on the</span>
          <span className="block text-[15px] font-semibold">App Store</span>
        </span>
      </a>
      <a
        href={ANDROID_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-2.5 rounded-xl px-4 py-2.5 transition ${base}`}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
          <path fill="#34A853" d="M3.6 2.3 13.3 12l-9.7 9.7c-.35-.2-.6-.6-.6-1.1V3.4c0-.5.25-.9.6-1.1z" />
          <path fill="#FBBC04" d="m16.6 15.3-3.3-3.3 3.3-3.3 3.7 2.1c1 .6 1 1.9 0 2.4l-3.7 2.1z" />
          <path fill="#EA4335" d="M16.6 15.3 13.3 12l-9.7 9.7c.3.2.8.2 1.2 0l11.8-6.4z" />
          <path fill="#4285F4" d="M16.6 8.7 4.8 2.3c-.4-.2-.9-.2-1.2 0l9.7 9.7 3.3-3.3z" />
        </svg>
        <span className="text-left leading-none">
          <span className="block text-[10px] opacity-80">Get it on</span>
          <span className="block text-[15px] font-semibold">Google Play</span>
        </span>
      </a>
    </div>
  );
}

export function Arrow() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d="M7 4l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TextLink({ href, children, onClick }) {
  const cls = `inline-flex items-center gap-1.5 border-b-2 border-[#0E2A2D]/15 pb-0.5 text-sm font-semibold ${INK} hover:border-[#1B7F74] hover:text-[#1B7F74]`;
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {children} <Arrow />
      </button>
    );
  }
  return (
    <Link href={href} className={cls}>
      {children} <Arrow />
    </Link>
  );
}

export function Check({ children }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[#D6F0C2] text-[#2E7D32]">
        <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
          <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span>{children}</span>
    </li>
  );
}

/* A two-column feature: coloured panel with the phone on one side, copy on the other. */
export function Feature({ id, tone, eyebrow, title, children, art, flip = false }) {
  return (
    <section id={id} className="grid items-center gap-6 md:grid-cols-2 md:gap-10">
      <div
        className={`relative flex min-h-[400px] items-center justify-center overflow-hidden rounded-[28px] px-6 py-10 sm:min-h-[500px] ${tone} ${flip ? 'md:order-2' : ''}`}
      >
        {art}
      </div>
      <div className={`px-1 sm:px-4 md:px-8 ${flip ? 'md:order-1' : ''}`}>
        <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">{eyebrow}</p>
        <h2 className={`mb-4 text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem] ${INK}`}>{title}</h2>
        <div className="space-y-4 text-[15px] leading-relaxed text-[#4A5F62]">{children}</div>
      </div>
    </section>
  );
}

export function Disclaimer() {
  return (
    <div className="container mx-auto px-4 pb-10 pt-8">
      <div role="note" className="flex items-start gap-3 rounded-2xl border border-[#F5C86B] bg-[#FFF6DD] px-5 py-4 text-[#7A4B00]">
        <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 flex-none" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 3 2 20h20L12 3z" strokeLinejoin="round" />
          <path d="M12 10v4" strokeLinecap="round" />
          <circle cx="12" cy="17" r="0.6" fill="currentColor" />
        </svg>
        <p className="text-sm font-semibold leading-relaxed">
          GlucoForager gives food information and estimates to support everyday choices. It isn’t a medical device and doesn’t replace
          advice from your healthcare team.
        </p>
      </div>
    </div>
  );
}
