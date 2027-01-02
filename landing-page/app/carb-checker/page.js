import Link from 'next/link';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import { Disclaimer, Phone, StoreBadges } from '../../components/home/parts';
import CarbCheckerTool from './CarbCheckerTool';
import { API_BASE, SITE_URL } from '../../lib/recipes';

export const revalidate = 3600;

const TITLE = 'Free Carb Checker: How Many Carbs Are in Your Meal?';
const DESCRIPTION =
  'Type any meal and see an estimate of its carbs in seconds, with a breakdown by food. Free, no signup. Made for people with type 1, type 2 and prediabetes.';

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/carb-checker` },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/carb-checker`, type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const FAQ = [
  {
    q: 'How does the carb checker work?',
    a: 'Type a meal the way you would describe it to a friend, for example "chicken burrito with rice". It estimates the carbs for a typical serving of each food, adds them up and tells you what it assumed, like the portion size.',
  },
  {
    q: 'How accurate is it?',
    a: 'It is an estimate based on standard nutrition data, so real meals can differ, especially portion sizes and restaurant recipes. That is why it shows a range. Use it as a guide, and check food labels where you have them.',
  },
  {
    q: 'Is it free?',
    a: 'Yes. You can check 3 meals a day here without signing up. The free GlucoForager app lets you check and log every meal, scan menus and food photos, and track your glucose.',
  },
  {
    q: 'Is this medical advice?',
    a: 'No. It is general information to help you plan meals. Always follow the advice of your doctor, nurse or dietitian, especially for insulin doses.',
  },
];

async function fetchExamples() {
  try {
    const res = await fetch(`${API_BASE}/api/public/carb-check/examples`, { next: { revalidate: 3600 } });
    if (!res.ok) return { enabled: true, examples: [] };
    return await res.json();
  } catch {
    return { enabled: true, examples: [] };
  }
}

export default async function CarbCheckerPage() {
  const data = await fetchExamples();
  const examples = Array.isArray(data?.examples) ? data.examples : [];

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'GlucoForager Free Carb Checker',
      url: `${SITE_URL}/carb-checker`,
      applicationCategory: 'HealthApplication',
      operatingSystem: 'Any',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      description: DESCRIPTION,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  ];

  return (
    <div className="min-h-screen bg-white text-[#0E2A2D]">
      {/* eslint-disable-next-line react/no-danger */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Header />

      <main className="pt-20">
        {/* HERO: full width, with the checker inside */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#0B3B3C] via-[#0F5552] to-[#1B7F74] text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-32 top-10 h-96 w-96 rounded-full bg-[#5FD1B8]/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-40 right-0 h-[28rem] w-[28rem] rounded-full bg-[#D9F0B8]/10 blur-3xl"
          />
          <div className="container relative mx-auto grid items-start gap-10 px-4 py-14 md:py-20 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
            <div className="lg:pt-6">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#CFF3EA] ring-1 ring-white/15">
                Free tool · No signup
              </p>
              <h1 className="text-[2.5rem] font-bold leading-[1.03] tracking-[-0.035em] sm:text-[3.4rem] lg:text-[3.8rem]">
                How many carbs are in your meal?
              </h1>
              <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-white/80">
                Type any meal the way you’d describe it to a friend. You’ll get an estimate in seconds, with a likely range and a breakdown
                by food.
              </p>
              <ul className="mt-8 grid max-w-lg gap-3 text-sm text-white/85 sm:grid-cols-3">
                {['Results in seconds', 'Breakdown by food', '3 free checks a day'].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[#9FE3D3] text-[#0B3B3C]">
                      <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
                        <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <CarbCheckerTool enabled={data?.enabled !== false} />
          </div>
        </section>

        <div className="container mx-auto space-y-16 px-4 py-16 md:space-y-24 md:py-20">
          {/* HOW IT WORKS */}
          <section>
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">How it works</p>
            <h2 className="mb-8 text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">Three steps, a few seconds.</h2>
            <div className="grid gap-4 md:grid-cols-3">
              {[
                ['1', 'Describe your meal', 'Plain words work best, like “two slices of toast with peanut butter”.'],
                ['2', 'We estimate each food', 'Each part of the meal gets a carb estimate for a typical serving.'],
                ['3', 'See the total and range', 'The total, a likely range and what we assumed about portions.'],
              ].map(([n, t, d]) => (
                <div key={n} className="rounded-[24px] border border-[#E6ECEC] p-6">
                  <span className="mb-5 flex h-10 w-10 items-center justify-center rounded-full bg-[#1B7F74] font-bold text-white">
                    {n}
                  </span>
                  <h3 className="mb-1.5 text-lg font-bold tracking-tight">{t}</h3>
                  <p className="text-sm leading-relaxed text-[#4A5F62]">{d}</p>
                </div>
              ))}
            </div>
          </section>

          {/* COMMON MEALS */}
          {examples.length ? (
            <section>
              <div className="mb-8 flex flex-col justify-between gap-3 md:flex-row md:items-end">
                <div>
                  <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">Quick reference</p>
                  <h2 className="text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">Carbs in common meals.</h2>
                </div>
                <p className="max-w-xs text-sm text-[#4A5F62]">Estimates for a typical adult serving.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {examples.map((e) => (
                  <div key={e.meal} className="flex items-center justify-between gap-4 rounded-2xl bg-[#F7FAF9] px-5 py-4">
                    <span className="text-[15px] font-medium">{e.meal}</span>
                    <span className="flex-none text-right">
                      <span className="block text-lg font-bold">≈ {e.carbs_g} g</span>
                      {Array.isArray(e.carbs_range) ? (
                        <span className="block text-xs text-[#8AA0A3]">
                          {e.carbs_range[0]}–{e.carbs_range[1]} g
                        </span>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* APP BAND */}
          <section className="overflow-hidden rounded-[32px] bg-[#E3F4EE]">
            <div className="grid items-center gap-8 px-6 pt-10 sm:px-10 md:grid-cols-[1.2fr_1fr] md:px-14 md:pt-0">
              <div className="md:py-14">
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">In the app</p>
                <h2 className="text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">
                  Check every meal. Just snap a photo.
                </h2>
                <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#4A5F62]">
                  Skip the typing. The free GlucoForager app reads your plate, a barcode or a restaurant menu, logs the meal and shows how it’s
                  likely to affect your glucose.
                </p>
                <div className="mt-6">
                  <StoreBadges />
                </div>
              </div>
              <div className="relative mx-auto h-[340px] w-full max-w-[320px] md:h-[420px]">
                <Phone
                  src="/screenshots/app/photo.webp"
                  alt="Photo scan result showing carbs and a good choice verdict"
                  className="absolute left-1/2 top-0 w-[230px] -translate-x-1/2 rotate-[-3deg] md:top-10 md:w-[250px]"
                />
              </div>
            </div>
          </section>

          {/* FAQ */}
          <section className="grid gap-8 md:grid-cols-[1fr_1.6fr]">
            <div>
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">FAQs</p>
              <h2 className="text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">Questions about the checker.</h2>
              <p className="mt-4 text-sm text-[#4A5F62]">
                Looking for meal ideas? Browse our{' '}
                <Link href="/recipes" className="font-semibold text-[#1B7F74] hover:underline">
                  diabetes-friendly recipes
                </Link>{' '}
                with carbs for every serving.
              </p>
            </div>
            <div className="divide-y divide-[#E6ECEC] border-y border-[#E6ECEC]">
              {FAQ.map((f) => (
                <details key={f.q} className="group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-[15px] font-semibold">
                    {f.q}
                    <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#F2F5F5] text-lg leading-none transition group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="pb-5 pr-10 text-sm leading-relaxed text-[#4A5F62]">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
        <Disclaimer />
      </main>
      <Footer />
    </div>
  );
}
