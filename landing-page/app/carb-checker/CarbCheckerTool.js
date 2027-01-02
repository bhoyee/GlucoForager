'use client';

import { useEffect, useState } from 'react';

const API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010').replace(/\/+$/, '');
const IOS_URL = 'https://apps.apple.com/us/app/glucoforager/id6758808427';
const ANDROID_URL =
  'https://play.google.com/store/apps/details?id=com.glucoforager.app&referrer=utm_source%3Dcarb_checker%26utm_medium%3Dweb';
const MAX_CHARS = 150;
const TRY = ['Chicken burrito with rice', 'Slice of pepperoni pizza', 'Porridge with banana', 'Fish and chips'];
// Refusals that are really "you've had your free checks": shown with the app button up front.
const APP_CODES = new Set(['daily_limit', 'busy', 'disabled']);

function platformOf() {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'desktop';
}

function countClick(target) {
  try {
    fetch(`${API}/api/public/carb-check/app-click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: target }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* counting is optional */
  }
}

function AppButtons({ platform }) {
  const btn =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0E2A2D] px-5 py-3 text-sm font-semibold text-white hover:bg-black';
  const ios = (
    <a key="ios" href={IOS_URL} target="_blank" rel="noopener noreferrer" onClick={() => countClick('ios')} className={btn}>
      Get it on the App Store
    </a>
  );
  const android = (
    <a key="android" href={ANDROID_URL} target="_blank" rel="noopener noreferrer" onClick={() => countClick('android')} className={btn}>
      Get it on Google Play
    </a>
  );
  const buttons = platform === 'ios' ? [ios] : platform === 'android' ? [android] : [ios, android];
  return <div className="mt-4 flex flex-col gap-3 sm:flex-row">{buttons}</div>;
}

function AppCard({ platform, heading }) {
  return (
    <div className="mt-6 rounded-2xl bg-[#E3F4EE] p-5 md:p-6">
      <p className="text-lg font-bold text-[#0E2A2D]">{heading || 'Want this for every meal?'}</p>
      <p className="mt-1 text-sm leading-relaxed text-[#4A5F62]">
        The free GlucoForager app checks the carbs in any meal, logs it, reads menus and food photos, suggests lower-carb swaps and tracks
        your glucose.
      </p>
      <AppButtons platform={platform} />
    </div>
  );
}

/* A simple bar showing the likely range, with the estimate marked. */
function RangeBar({ value, range }) {
  if (!Array.isArray(range) || range.length !== 2) return null;
  const [lo, hi] = range;
  const max = Math.max(hi * 1.25, value + 10, 20);
  const left = (lo / max) * 100;
  const width = Math.max(((hi - lo) / max) * 100, 2);
  const mark = Math.min((value / max) * 100, 100);
  return (
    <div className="mt-4">
      <div className="relative h-2.5 rounded-full bg-[#EEF2F2]">
        <div className="absolute h-2.5 rounded-full bg-[#9FE3D3]" style={{ left: `${left}%`, width: `${width}%` }} />
        <div
          className="absolute -top-1 h-[18px] w-[18px] -translate-x-1/2 rounded-full border-[3px] border-white bg-[#1B7F74] shadow"
          style={{ left: `${mark}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-[#4A5F62]">
        <span>0 g</span>
        <span>
          Likely {lo}–{hi} g
        </span>
        <span>{Math.round(max)} g</span>
      </div>
    </div>
  );
}

export default function CarbCheckerTool({ enabled = true }) {
  const [meal, setMeal] = useState('');
  const [trap, setTrap] = useState('');
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState(null);
  const [platform, setPlatform] = useState('desktop');

  useEffect(() => setPlatform(platformOf()), []);

  const check = async (event) => {
    event?.preventDefault();
    const text = meal.trim();
    if (text.length < 2 || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/api/public/carb-check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meal: text, website: trap }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = data?.detail || {};
        setError({ code: detail.code || 'error', message: detail.message || 'Something went wrong. Please try again.' });
        if (APP_CODES.has(detail.code)) setAnswer(null);
      } else {
        setAnswer(data);
      }
    } catch {
      setError({ code: 'network', message: "We couldn't reach the checker. Please try again." });
    } finally {
      setLoading(false);
    }
  };

  const card = 'rounded-[28px] bg-white p-6 text-[#0E2A2D] shadow-[0_30px_60px_-25px_rgba(0,0,0,0.45)] sm:p-8';

  if (!enabled) {
    return (
      <div className={card}>
        <p className="text-lg font-bold">The carb checker is resting today.</p>
        <p className="mt-1 text-sm text-[#4A5F62]">Get the free app to check the carbs in any meal.</p>
        <AppButtons platform={platform} />
      </div>
    );
  }

  const result = answer?.result;
  const limitHit = error && APP_CODES.has(error.code);
  const items = Array.isArray(result?.items) ? result.items : [];
  const biggest = Math.max(1, ...items.map((i) => Number(i.carbs_g) || 0));

  return (
    <div className={card}>
      <form onSubmit={check}>
        <label htmlFor="meal" className="block text-sm font-semibold">
          What are you eating?
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            id="meal"
            value={meal}
            onChange={(e) => setMeal(e.target.value.slice(0, MAX_CHARS))}
            maxLength={MAX_CHARS}
            placeholder="e.g. chicken burrito with rice"
            autoComplete="off"
            className="w-full flex-1 rounded-xl border border-[#D5DFDF] px-4 py-3.5 text-base outline-none transition placeholder:text-[#9AACAE] focus:border-[#1B7F74] focus:ring-4 focus:ring-[#1B7F74]/10"
          />
          {/* Hidden from people; bots that fill every field get turned away. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
            <label htmlFor="website">Website</label>
            <input id="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </div>
          <button
            type="submit"
            disabled={loading || meal.trim().length < 2}
            className="rounded-xl bg-[#1B7F74] px-6 py-3.5 font-semibold text-white transition hover:bg-[#156A61] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Checking…' : 'Check carbs'}
          </button>
        </div>
      </form>

      {!answer && !error ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#8AA0A3]">Try</span>
          {TRY.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setMeal(t)}
              className="rounded-full bg-[#F3F7F6] px-3 py-1.5 text-sm text-[#3D5255] transition hover:bg-[#E3F4EE] hover:text-[#1B7F74]"
            >
              {t}
            </button>
          ))}
        </div>
      ) : null}

      {error && !limitHit ? (
        <p className="mt-4 rounded-xl border border-[#F5C86B] bg-[#FFF6DD] px-4 py-3 text-sm text-[#7A4B00]" role="alert">
          {error.message}
        </p>
      ) : null}

      {result ? (
        <div className="mt-6 border-t border-[#EEF2F2] pt-6" aria-live="polite">
          <p className="text-sm font-semibold capitalize text-[#4A5F62]">{answer.meal}</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-5xl font-bold tracking-tight text-[#0E2A2D]">≈ {result.carbs_g}</span>
            <span className="text-lg font-semibold text-[#4A5F62]">g carbs</span>
          </p>
          <RangeBar value={Number(result.carbs_g) || 0} range={result.carbs_range} />

          {items.length ? (
            <ul className="mt-6 space-y-3">
              {items.map((item) => (
                <li key={item.name}>
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="text-[#0E2A2D]">{item.name}</span>
                    <span className="whitespace-nowrap font-semibold">{item.carbs_g} g</span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-[#F3F7F6]">
                    <div
                      className="h-1.5 rounded-full bg-[#1B7F74]"
                      style={{ width: `${Math.max(((Number(item.carbs_g) || 0) / biggest) * 100, 3)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {result.assumed ? <p className="mt-5 text-sm leading-relaxed text-[#4A5F62]">{result.assumed}</p> : null}
          {result.carbs_g >= 60 ? (
            <p className="mt-4 rounded-xl bg-[#F3F7F6] px-4 py-3 text-sm text-[#0E2A2D]">
              That’s a high-carb meal. The app suggests lower-carb swaps you can make.
            </p>
          ) : null}
          <p className="mt-4 inline-flex rounded-full bg-[#F3F7F6] px-3 py-1 text-xs font-semibold text-[#4A5F62]">
            {answer.remaining_today > 0
              ? `${answer.remaining_today} free check${answer.remaining_today === 1 ? '' : 's'} left today`
              : 'That was your last free check today'}
          </p>
        </div>
      ) : null}

      {limitHit ? <AppCard platform={platform} heading={error.message} /> : result ? <AppCard platform={platform} /> : null}

      <p className="mt-5 text-xs text-[#8AA0A3]">
        Estimates only, not medical advice. Real portions and recipes vary; check food labels where you can.
      </p>
    </div>
  );
}
