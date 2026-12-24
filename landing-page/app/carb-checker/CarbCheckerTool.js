'use client';

import { useEffect, useState } from 'react';

const API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010').replace(/\/+$/, '');
const IOS_URL = 'https://apps.apple.com/us/app/glucoforager/id6758808427';
const ANDROID_URL =
  'https://play.google.com/store/apps/details?id=com.glucoforager.app&referrer=utm_source%3Dcarb_checker%26utm_medium%3Dweb';
const MAX_CHARS = 150;
const TRY = ['Chicken burrito with rice', 'Slice of pepperoni pizza', 'Bowl of porridge with banana', 'Fish and chips'];
// Refusals that are really "you've had your free checks": shown with the app button up front.
const APP_CODES = new Set(['daily_limit', 'busy', 'disabled']);

function platformOf() {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'desktop';
}

function AppButtons({ platform }) {
  const click = (target) => {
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
  };
  const ios = (
    <a key="ios" href={IOS_URL} target="_blank" rel="noopener noreferrer" onClick={() => click('ios')}
      className="inline-flex items-center justify-center rounded-xl bg-gray-900 px-5 py-3 font-semibold text-white hover:bg-black">
      Get it on the App Store
    </a>
  );
  const android = (
    <a key="android" href={ANDROID_URL} target="_blank" rel="noopener noreferrer" onClick={() => click('android')}
      className="inline-flex items-center justify-center rounded-xl bg-gray-900 px-5 py-3 font-semibold text-white hover:bg-black">
      Get it on Google Play
    </a>
  );
  const buttons = platform === 'ios' ? [ios] : platform === 'android' ? [android] : [ios, android];
  return <div className="mt-4 flex flex-col gap-3 sm:flex-row">{buttons}</div>;
}

function AppCard({ platform, heading }) {
  return (
    <div className="mt-6 rounded-2xl bg-teal-50 p-5 md:p-6">
      <p className="text-lg font-bold text-gray-900">{heading || 'Want this for every meal?'}</p>
      <p className="mt-1 text-gray-700">
        The free GlucoForager app checks the carbs in any meal, logs it, scans menus and food photos, suggests
        lower-carb swaps and tracks your glucose.
      </p>
      <AppButtons platform={platform} />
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

  if (!enabled) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <p className="text-gray-800">The carb checker is resting today. Get the free app to check the carbs in any meal.</p>
        <AppButtons platform={platform} />
      </div>
    );
  }

  const result = answer?.result;
  const limitHit = error && APP_CODES.has(error.code);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:p-7">
      <form onSubmit={check}>
        <label htmlFor="meal" className="block text-sm font-semibold text-gray-800">What are you eating?</label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            id="meal"
            value={meal}
            onChange={(e) => setMeal(e.target.value.slice(0, MAX_CHARS))}
            maxLength={MAX_CHARS}
            placeholder="e.g. chicken burrito with rice"
            autoComplete="off"
            className="w-full flex-1 rounded-xl border border-gray-300 px-4 py-3 text-base text-gray-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          {/* Hidden from people; bots that fill every field get turned away. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
            <label htmlFor="website">Website</label>
            <input id="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </div>
          <button
            type="submit"
            disabled={loading || meal.trim().length < 2}
            className="rounded-xl bg-teal-700 px-6 py-3 font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Checking…' : 'Check carbs'}
          </button>
        </div>
      </form>

      {!answer && !error ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="py-1 text-sm text-gray-500">Try:</span>
          {TRY.map((t) => (
            <button key={t} type="button" onClick={() => setMeal(t)}
              className="rounded-full border border-gray-200 px-3 py-1 text-sm text-gray-700 hover:border-teal-600 hover:text-teal-700">
              {t}
            </button>
          ))}
        </div>
      ) : null}

      {error && !limitHit ? (
        <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-amber-900" role="alert">{error.message}</p>
      ) : null}

      {result ? (
        <div className="mt-6" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gray-100 pb-3">
            <h2 className="text-xl font-bold text-gray-900">{answer.meal}</h2>
            <p className="text-2xl font-extrabold text-teal-800">≈ {result.carbs_g} g carbs</p>
          </div>
          {Array.isArray(result.items) && result.items.length ? (
            <ul className="mt-3 divide-y divide-gray-100">
              {result.items.map((item) => (
                <li key={item.name} className="flex justify-between gap-4 py-2 text-gray-800">
                  <span>{item.name}</span>
                  <span className="font-semibold whitespace-nowrap">{item.carbs_g} g</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-3 text-sm text-gray-600">
            {Array.isArray(result.carbs_range) ? `Likely range ${result.carbs_range[0]}–${result.carbs_range[1]} g. ` : ''}
            {result.assumed || ''}
          </p>
          {result.carbs_g >= 60 ? (
            <p className="mt-3 rounded-xl bg-gray-50 px-4 py-3 text-gray-800">
              That's a high-carb meal. The app suggests lower-carb swaps you can make.
            </p>
          ) : null}
          <p className="mt-3 text-sm text-gray-500">
            {answer.remaining_today > 0
              ? `${answer.remaining_today} free check${answer.remaining_today === 1 ? '' : 's'} left today.`
              : 'That was your last free check today.'}
          </p>
        </div>
      ) : null}

      {limitHit ? (
        <AppCard platform={platform} heading={error.message} />
      ) : result ? (
        <AppCard platform={platform} />
      ) : null}

      <p className="mt-5 text-xs text-gray-500">
        Estimates only, not medical advice. Real portions and recipes vary; check food labels where you can.
      </p>
    </div>
  );
}
