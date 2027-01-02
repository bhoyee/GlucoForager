import Link from 'next/link';
import { notFound } from 'next/navigation';
import Footer from '../../components/Footer';
import ScrollControls from '../../components/ScrollControls';
import Header from '../../components/Header';
import PageHero, { HeroTicks } from '../../components/PageHero';
import BlogCoverImage from '../../components/BlogCoverImage';
import { formatDMY } from '../../lib/formatDate';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';
const API_BASE = API_URL.replace(/\/+$/, '');
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.glucoforager.com').replace(/\/+$/, '');

const metadata = {
  title: 'GlucoForager Blog',
  description: 'Diabetes-friendly cooking tips, low-glycemic recipes, and product updates from GlucoForager.',
  alternates: { canonical: '/blog' },
  openGraph: {
    title: 'GlucoForager Blog',
    description: 'Diabetes-friendly cooking tips, low-glycemic recipes, and product updates from GlucoForager.',
    url: '/blog',
    type: 'website',
    images: [{ url: '/blog/opengraph-image', width: 1200, height: 630, alt: 'GlucoForager Blog' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GlucoForager Blog',
    description: 'Diabetes-friendly cooking tips, low-glycemic recipes, and product updates from GlucoForager.',
    images: ['/blog/twitter-image'],
  },
};

function blogPageNumber(value) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function generateMetadata({ searchParams }) {
  const page = blogPageNumber(searchParams?.page);
  if (page === 1) return metadata;
  const url = `/blog?page=${page}`;
  return {
    ...metadata,
    title: `GlucoForager Blog | Page ${page}`,
    alternates: { canonical: url },
    openGraph: { ...metadata.openGraph, url },
  };
}

const stripHtml = (value) =>
  String(value || '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const resolveImageUrl = (value) => {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/')) return `${API_BASE}${url}`;
  return `${API_BASE}/${url.replace(/^\/+/, '')}`;
};

export default async function BlogIndexPage({ searchParams }) {
  const page = blogPageNumber(searchParams?.page);
  const pageSize = 12;

  let data = { items: [], total: 0 };
  let unavailable = false;
  try {
    const response = await fetch(`${API_BASE}/api/blog/posts?page=${page}&page_size=${pageSize}`, {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Request failed');
    data = await response.json();
  } catch {
    unavailable = true;
  }

  const items = Array.isArray(data?.items) ? data.items : [];
  const total = Number(data?.total || 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (!unavailable && page > totalPages) notFound();

  // Page 1 features the newest post in the hero; the grid shows the rest.
  const featured = page === 1 && items.length ? items[0] : null;
  const rest = featured ? items.slice(1) : items;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'GlucoForager Blog',
    url: `${SITE_URL}/blog`,
    blogPost: items.map((post) => ({
      '@type': 'BlogPosting',
      headline: post.title,
      url: `${SITE_URL}/blog/${post.slug}`,
      datePublished: post.published_at || undefined,
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Header />
      <main className="min-h-screen bg-white pt-20">
        <PageHero
          eyebrow="The GlucoForager blog"
          title="Food guides for living well with diabetes."
          aside={
            featured ? (
              <Link
                href={`/blog/${featured.slug}`}
                className="group block overflow-hidden rounded-[24px] bg-white text-[#0E2A2D] shadow-[0_30px_60px_-25px_rgba(0,0,0,0.5)]"
              >
                <BlogCoverImage
                  title={featured.title}
                  imageUrl={resolveImageUrl(featured.image_url)}
                  aspect="16/9"
                  roundedClass="rounded-none"
                  containerClassName="bg-gray-100"
                />
                <div className="p-6">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">
                    Latest{featured.published_at ? ` · ${formatDMY(featured.published_at)}` : ''}
                  </p>
                  <h2 className="mt-2 text-xl font-bold leading-snug tracking-tight group-hover:text-[#1B7F74]">{featured.title}</h2>
                  {featured.excerpt ? <p className="mt-2 line-clamp-2 text-sm text-[#4A5F62]">{stripHtml(featured.excerpt)}</p> : null}
                  <p className="mt-4 text-sm font-semibold text-[#1B7F74]">Read the article →</p>
                </div>
              </Link>
            ) : null
          }
        >
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-white/80">
            Plain answers about the foods you eat every day, diabetes-friendly recipes and practical tips for steadier blood sugar.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/recipes" className="rounded-full bg-white px-6 py-3 font-semibold text-[#0E2A2D] shadow hover:bg-[#E3F4EE]">
              Browse recipes
            </Link>
            <Link href="/carb-checker" className="rounded-full border border-white/30 px-6 py-3 font-semibold text-white hover:bg-white/10">
              Free carb checker
            </Link>
          </div>
          <HeroTicks items={['Plain-English guides', 'Recipes with carbs worked out', 'Free to read']} />
        </PageHero>
        <div className="container mx-auto px-4 py-12">
          <div className="space-y-8">
            {page > 1 ? (
              <h2 className="text-2xl font-bold tracking-tight text-[#0E2A2D]">All articles · page {page}</h2>
            ) : rest.length ? (
              <h2 className="text-2xl font-bold tracking-tight text-[#0E2A2D]">More articles</h2>
            ) : null}
            {items.length === 0 ? (
              <div className="rounded-2xl border border-gray-200 bg-white p-8">
                <h2 className="text-xl font-bold text-gray-900">No posts yet</h2>
                <p className="text-gray-700 mt-2">
                  {unavailable ? 'Blog is temporarily unavailable. Please try again soon.' : 'Check back soon.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {rest.map((post) => (
                  <article
                    key={post.id}
                    className="overflow-hidden rounded-[24px] border border-[#E6ECEC] bg-white transition hover:-translate-y-0.5 hover:shadow-lg"
                  >
                    <BlogCoverImage
                      title={post.title}
                      imageUrl={resolveImageUrl(post.image_url)}
                      aspect="16/9"
                      roundedClass="rounded-none"
                      containerClassName="bg-gray-100"
                    />
                    <div className="p-6">
                      <p className="text-sm text-gray-500">{post.published_at ? formatDMY(post.published_at) : 'Unpublished'}</p>
                      <h2 className="text-xl font-bold text-gray-900 mt-2">
                        <Link href={`/blog/${post.slug}`} className="hover:text-teal-700">
                          {post.title}
                        </Link>
                      </h2>
                      {post.excerpt ? <p className="text-gray-700 mt-3 text-sm">{stripHtml(post.excerpt)}</p> : null}
                      <div className="mt-4">
                        <Link href={`/blog/${post.slug}`} className="text-teal-700 font-semibold hover:text-teal-900">
                          Read more →
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {totalPages > 1 ? (
              <div className="flex items-center justify-between gap-4 pt-4">
                <Link
                  href={`/blog?page=${Math.max(1, page - 1)}`}
                  className={`inline-flex items-center justify-center rounded-full border px-4 py-2 text-sm font-semibold ${
                    page === 1 ? 'text-gray-400 border-gray-200 pointer-events-none' : 'text-teal-700 border-teal-200 hover:bg-teal-50'
                  }`}
                >
                  Prev
                </Link>
                <p className="text-sm text-gray-600">
                  Page {page} of {totalPages}
                </p>
                <Link
                  href={`/blog?page=${Math.min(totalPages, page + 1)}`}
                  className={`inline-flex items-center justify-center rounded-full border px-4 py-2 text-sm font-semibold ${
                    page === totalPages
                      ? 'text-gray-400 border-gray-200 pointer-events-none'
                      : 'text-teal-700 border-teal-200 hover:bg-teal-50'
                  }`}
                >
                  Next
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </main>
      <ScrollControls />
      <Footer />
    </>
  );
}
