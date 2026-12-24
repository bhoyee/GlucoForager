import Link from 'next/link';
import Footer from '../../components/Footer';
import BlogTopBar from '../../components/BlogTopBar';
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
    <main className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
      {/* eslint-disable-next-line react/no-danger */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <BlogTopBar rightHref="/download" rightLabel="Get the app" />

      <section className="bg-gradient-to-br from-teal-800 to-emerald-700 text-white">
        <div className="container mx-auto max-w-3xl px-4 py-10 md:py-14 text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-teal-100">Free tool · No signup</p>
          <h1 className="mt-2 text-3xl font-extrabold leading-tight md:text-5xl">Free Carb Checker</h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-teal-50/90">
            Type any meal and see how many carbs are in it, in seconds.
          </p>
        </div>
      </section>

      <div className="container mx-auto max-w-3xl px-4 -mt-6 md:-mt-8">
        <CarbCheckerTool enabled={data?.enabled !== false} />
      </div>

      {examples.length ? (
        <section className="container mx-auto max-w-3xl px-4 mt-12">
          <h2 className="text-2xl font-bold text-gray-900">Carbs in common meals</h2>
          <p className="mt-2 text-gray-600">Estimates for a typical adult serving.</p>
          <div className="mt-5 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <table className="w-full text-left">
              <thead className="bg-gray-50 text-sm text-gray-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Meal</th>
                  <th className="px-4 py-3 font-semibold text-right">Carbs</th>
                </tr>
              </thead>
              <tbody>
                {examples.map((e) => (
                  <tr key={e.meal} className="border-t border-gray-100">
                    <td className="px-4 py-3 text-gray-900">{e.meal}</td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900 whitespace-nowrap">
                      ≈ {e.carbs_g} g
                      {Array.isArray(e.carbs_range) ? (
                        <span className="ml-2 text-sm font-normal text-gray-500">
                          ({e.carbs_range[0]}–{e.carbs_range[1]} g)
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="container mx-auto max-w-3xl px-4 mt-12">
        <h2 className="text-2xl font-bold text-gray-900">Questions</h2>
        <div className="mt-5 space-y-4">
          {FAQ.map((f) => (
            <div key={f.q} className="rounded-2xl border border-gray-200 bg-white p-5">
              <h3 className="font-semibold text-gray-900">{f.q}</h3>
              <p className="mt-2 text-gray-700 leading-relaxed">{f.a}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-gray-700">
          Looking for meal ideas? Browse our{' '}
          <Link href="/recipes" className="font-semibold text-teal-700 hover:text-teal-800">
            diabetes-friendly recipes
          </Link>{' '}
          with carbs for every serving.
        </p>
      </section>

      <div className="h-16" />
      <Footer />
    </main>
  );
}
