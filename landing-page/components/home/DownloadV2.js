'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import Header from '../Header';
import Footer from '../Footer';
import { ANDROID_URL, Arrow, Disclaimer, INK, IOS_URL, Phone, StoreBadges } from './parts';

const STEPS = [
  { n: '1', title: 'Download the app', text: 'Free on the App Store and Google Play.' },
  { n: '2', title: 'Tell us about you', text: 'Pick your type of diabetes and we set a daily carb goal to match.' },
  { n: '3', title: 'Snap your next meal', text: 'Get the carbs, a clear verdict and a better swap in seconds.' },
];

const PERKS = [
  {
    tone: 'bg-[#EEF6D5]',
    title: 'Snap and scan',
    text: 'Photo of your plate, a barcode at the shop or a restaurant menu. Carbs and a verdict in seconds.',
  },
  {
    tone: 'bg-[#FDEBDD]',
    title: 'Swap and cook',
    text: 'Lower-impact swaps for the foods you love, and recipes from what’s already in your fridge.',
  },
  {
    tone: 'bg-[#E4F1FB]',
    title: 'Track and learn',
    text: 'Log meals and glucose, see your carbs left for today and find out which foods raise you.',
  },
];

function QrCard({ label, url }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white p-3 pr-5">
      <QRCodeSVG value={url} size={76} />
      <div className="text-xs leading-snug text-[#4A5F62]">
        <span className="block text-sm font-semibold text-[#0E2A2D]">{label}</span>
        Scan with your phone’s camera
      </div>
    </div>
  );
}

export default function DownloadV2() {
  // Put the visitor's own store first; everyone still sees both.
  const [device, setDevice] = useState('');
  useEffect(() => {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) setDevice('ios');
    else if (/Android/i.test(ua)) setDevice('android');
  }, []);

  return (
    <div className={`min-h-screen bg-white ${INK}`}>
      <Header />
      <main className="pt-24">
        <div className="container mx-auto space-y-6 px-4 md:space-y-8">
          {/* HERO */}
          <section className="relative overflow-hidden rounded-[32px] bg-[#E3F4EE] px-6 pt-10 sm:px-10 md:px-14 md:pt-14">
            <div className="grid items-end gap-8 md:grid-cols-[1.1fr_1fr] md:items-start">
              <div className="pb-10 md:pb-16">
                <h1 className="mb-5 max-w-[540px] text-[2.5rem] font-bold leading-[1.03] tracking-[-0.035em] sm:text-[3.4rem] lg:text-[3.6rem]">
                  Get GlucoForager on your phone.
                </h1>
                <p className="mb-8 max-w-md text-[17px] leading-relaxed text-[#4A5F62]">
                  Know what a meal will do to your blood sugar before you eat it. Free to download on iPhone and Android.
                </p>

                {device ? (
                  <a
                    href={device === 'ios' ? IOS_URL : ANDROID_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mb-4 inline-flex items-center gap-2 rounded-full bg-[#1B7F74] px-6 py-3.5 text-base font-semibold text-white hover:bg-[#156A61]"
                  >
                    Get it on {device === 'ios' ? 'the App Store' : 'Google Play'} <Arrow />
                  </a>
                ) : null}

                <StoreBadges />

                <div className="mt-8 hidden flex-wrap gap-3 md:flex">
                  <QrCard label="iPhone" url={IOS_URL} />
                  <QrCard label="Android" url={ANDROID_URL} />
                </div>
                <p className="mt-5 text-xs text-[#4A5F62]">Free download</p>
              </div>

              <div className="relative mx-auto h-[440px] w-full max-w-[460px] md:h-auto md:self-stretch">
                <Phone
                  src="/screenshots/app/photo.webp"
                  alt="Photo scan result showing a good choice with carbs"
                  priority
                  className="absolute left-[4%] top-10 w-[210px] -rotate-6 sm:w-[240px]"
                />
                <Phone
                  src="/screenshots/app/home.webp"
                  alt="GlucoForager home screen"
                  priority
                  className="absolute right-[4%] top-0 w-[220px] rotate-3 sm:w-[255px]"
                />
              </div>
            </div>
          </section>

          {/* STEPS */}
          <section className="pt-10">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">Getting started</p>
            <h2 className="mb-8 text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">
              Three steps to your first meal.
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {STEPS.map((s) => (
                <div key={s.n} className="rounded-[24px] border border-[#E6ECEC] p-6">
                  <span className="mb-5 flex h-10 w-10 items-center justify-center rounded-full bg-[#1B7F74] text-base font-bold text-white">
                    {s.n}
                  </span>
                  <h3 className="mb-1.5 text-lg font-bold tracking-tight">{s.title}</h3>
                  <p className="text-sm leading-relaxed text-[#4A5F62]">{s.text}</p>
                </div>
              ))}
            </div>
          </section>

          {/* WHAT YOU GET */}
          <section className="pt-10">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">In the app</p>
            <h2 className="mb-8 text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">Everything in one place.</h2>
            <div className="grid gap-4 md:grid-cols-3">
              {PERKS.map((p) => (
                <div key={p.title} className={`rounded-[24px] p-6 ${p.tone}`}>
                  <h3 className="mb-2 text-xl font-bold tracking-tight">{p.title}</h3>
                  <p className="text-sm leading-relaxed text-[#4A5F62]">{p.text}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-6 text-sm font-semibold">
              <Link href="/features" className="inline-flex items-center gap-1.5 hover:text-[#1B7F74]">
                See all features <Arrow />
              </Link>
              <Link href="/pricing" className="inline-flex items-center gap-1.5 hover:text-[#1B7F74]">
                What’s included in Premium? <Arrow />
              </Link>
              <Link href="/blog" className="inline-flex items-center gap-1.5 hover:text-[#1B7F74]">
                Read the blog <Arrow />
              </Link>
            </div>
          </section>

          {/* CTA BAND */}
          <section className="!mt-16 overflow-hidden rounded-[32px] bg-[#D9F0B8] px-6 py-10 sm:px-12 sm:py-14">
            <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
              <h2 className="text-[2.2rem] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[3rem]">
                Know before
                <br />
                you eat.
              </h2>
              <StoreBadges />
            </div>
          </section>
        </div>

        <Disclaimer />
      </main>
      <Footer />
    </div>
  );
}
