import { Fragment } from 'react';
import Link from 'next/link';
import BlogComments from '../../../components/BlogComments';
import BlogShare from '../../../components/BlogShare';
import BlogTopBar from '../../../components/BlogTopBar';
import BlogCoverImage from '../../../components/BlogCoverImage';
import BlogAppPromo from '../../../components/BlogAppPromo';
import BlogImageFallback from '../../../components/BlogImageFallback';
import { formatDMY } from '../../../lib/formatDate';
import { blogGuides } from '../../../lib/blogGuides';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010';
const API_BASE = API_URL.replace(/\/+$/, '');
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.glucoforager.com').replace(/\/+$/, '');

const isLocalhostApi = (value) => /\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(String(value || '').trim());

const apiBaseForRendering = (() => {
  // Only "upgrade" http -> https in real production deployments. For local dev, upgrading breaks
  // images because uvicorn isn't serving TLS (it logs "Invalid HTTP request received").
  if (
    process.env.NODE_ENV === 'production' &&
    SITE_URL.startsWith('https://') &&
    API_BASE.startsWith('http://') &&
    !isLocalhostApi(API_BASE)
  ) {
    return `https://${API_BASE.slice('http://'.length)}`;
  }
  return API_BASE;
})();

const stripHtml = (value) =>
  String(value || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const resolveImageUrl = (value) => {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/')) return `${apiBaseForRendering}${url}`;
  return `${apiBaseForRendering}/${url.replace(/^\/+/, '')}`;
};

const escapeHtml = (value) =>
  String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

function rewriteContentHtml(html) {
  const source = String(html || '');
  if (!source) return '';

  const escapeAttr = (value) => String(value || '').replaceAll('"', '&quot;');

  const toUploadsPaths = (src) => {
    const url = String(src || '').trim();
    if (!url) return null;

    const relApiUploads = url.match(/^(\/api\/uploads\/.+)$/i);
    if (relApiUploads) return { path: relApiUploads[1], kind: 'api' };

    const relUploads = url.match(/^(\/uploads\/.+)$/i);
    if (relUploads) return { path: relUploads[1], kind: 'root' };

    const absApiUploads = url.match(/^https?:\/\/[^/]+(\/api\/uploads\/.+)$/i);
    if (absApiUploads) return { path: absApiUploads[1], kind: 'api' };

    const absUploads = url.match(/^https?:\/\/[^/]+(\/uploads\/.+)$/i);
    if (absUploads) return { path: absUploads[1], kind: 'root' };

    const localhostMatch = url.match(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(\/uploads\/.+)$/i);
    if (localhostMatch) return { path: localhostMatch[1], kind: 'root' };

    return null;
  };

  const rewriteUploadsHost = (value) => {
    const url = String(value || '').trim();
    if (!url) return url;

    // Only rewrite our own uploads paths; leave external images untouched.
    // - /uploads/... (relative)
    // - http(s)://<anything>/uploads/... (absolute)
    const info = toUploadsPaths(url);
    if (info) return `${apiBaseForRendering}${info.path}`;

    return url;
  };

  return source.replace(/(<img[^>]+src=['"])([^'"]+)(['"][^>]*>)/gi, (_m, p1, src, p3) => {
    const primary = rewriteUploadsHost(src);

    const info = toUploadsPaths(src);
    if (!info) return `${p1}${primary}${p3}`;

    // Provide a fallback URL so the client can swap if the primary path isn't exposed
    // (some proxies only expose `/api/*`, others expose `/uploads/*`).
    const fallbackPath = info.path.startsWith('/api/uploads/')
      ? info.path.replace('/api/uploads/', '/uploads/')
      : info.path.replace('/uploads/', '/api/uploads/');
    const fallback = `${apiBaseForRendering}${fallbackPath}`;
    const withFallback = p3.replace(/>$/, ` data-gf-fallback-src="${escapeAttr(fallback)}">`);

    return `${p1}${primary}${withFallback}`;
  });
}

const CONTENT_HTML_CLASS =
  'text-gray-800 leading-7 [&_p]:mt-4 [&_h1]:text-3xl [&_h1]:font-extrabold [&_h1]:text-gray-900 [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-gray-900 [&_h3]:mt-6 [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-gray-900 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mt-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mt-4 [&_li]:mt-1 [&_a]:text-teal-700 [&_a]:font-semibold hover:[&_a]:text-teal-900';

// Where to place the app card inside an article: before the section heading nearest the middle,
// or else after the paragraph nearest the middle. Returns -1 when the article is too short.
function midArticleSplitIndex(html) {
  if (html.length < 2500) return -1;
  const middle = html.length / 2;
  const nearest = (indexes) =>
    indexes.filter((i) => i > html.length * 0.25 && i < html.length * 0.75).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  const headings = [...html.matchAll(/<h2[\s>]/gi)].map((m) => m.index);
  const atHeading = nearest(headings);
  if (atHeading !== undefined) return atHeading;
  const paragraphEnds = [...html.matchAll(/<\/p>/gi)].map((m) => m.index + m[0].length);
  const atParagraph = nearest(paragraphEnds);
  return atParagraph === undefined ? -1 : atParagraph;
}

function renderContent(content) {
  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(String(content || ''));
  if (looksLikeHtml) {
    const safeHtml = rewriteContentHtml(content);
    const split = midArticleSplitIndex(safeHtml);
    const parts = split < 0 ? [safeHtml] : [safeHtml.slice(0, split), safeHtml.slice(split)];
    return parts.map((part, idx) => (
      <div key={idx}>
        {idx > 0 ? <BlogAppPromo /> : null}
        <div
          className={CONTENT_HTML_CLASS}
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: part }}
        />
      </div>
    ));
  }

  const blocks = String(content || '')
    .split(/\n{2,}/g)
    .map((block) => block.trim())
    .filter(Boolean);

  const promoAfter = blocks.length >= 6 ? Math.floor(blocks.length / 2) - 1 : -1;
  return blocks.map((block, idx) => (
    <Fragment key={idx}>
      {renderBlock(block)}
      {idx === promoAfter ? <BlogAppPromo /> : null}
    </Fragment>
  ));
}

function renderBlock(block) {
  const lines = block.split('\n').map((l) => l.trim());
  const isH2 = lines.length === 1 && lines[0].startsWith('## ');
  const isH1 = lines.length === 1 && lines[0].startsWith('# ');
  const isList = lines.every((l) => l.startsWith('- '));

  if (isH1) {
    return (
      <h2 className="text-2xl font-bold text-gray-900 mt-8">
        {lines[0].slice(2)}
      </h2>
    );
  }
  if (isH2) {
    return (
      <h3 className="text-xl font-bold text-gray-900 mt-6">
        {lines[0].slice(3)}
      </h3>
    );
  }
  if (isList) {
    return (
      <ul className="list-disc pl-6 space-y-1 text-gray-800">
        {lines.map((l) => (
          <li key={l}>{l.slice(2)}</li>
        ))}
      </ul>
    );
  }

  const safe = escapeHtml(block).replaceAll('\n', '<br />');
  return (
    <p
      className="text-gray-800 leading-7"
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: safe }}
    />
  );
}

export async function generateMetadata({ params }) {
  try {
    const response = await fetch(`${API_URL}/api/blog/posts/${encodeURIComponent(params.slug)}`, {
      next: { revalidate: 10 },
    });
    if (!response.ok) return {};
    const post = await response.json();
    const url = `${SITE_URL}/blog/${post.slug}`;
    const coverUrl = resolveImageUrl(post.image_url);
    const imageUrl = coverUrl ? coverUrl : `${SITE_URL}/blog/${post.slug}/opengraph-image`;
    const metaTitle = (post.seo_title || post.title || '').trim();
    const metaDescription = stripHtml(blogGuides[post.slug]?.description || post.seo_description || post.excerpt || post.title);
    return {
      title: metaTitle || post.title,
      description: metaDescription || post.title,
      alternates: { canonical: url },
      openGraph: {
        title: metaTitle || post.title,
        description: metaDescription || post.title,
        url,
        type: 'article',
        images: [{ url: imageUrl, width: 1200, height: 630, alt: metaTitle || post.title }],
      },
      twitter: {
        card: 'summary_large_image',
        title: metaTitle || post.title,
        description: metaDescription || post.title,
        images: [imageUrl],
      },
    };
  } catch {
    return {};
  }
}

export default async function BlogPostPage({ params }) {
  const slug = params.slug;

  let postRes;
  let commentsRes;
  try {
    [postRes, commentsRes] = await Promise.all([
      fetch(`${API_URL}/api/blog/posts/${encodeURIComponent(slug)}`, { next: { revalidate: 10 } }),
      fetch(`${API_URL}/api/blog/posts/${encodeURIComponent(slug)}/comments`, { next: { revalidate: 10 } }),
    ]);
  } catch {
    postRes = null;
  }

  if (!postRes || !postRes.ok) {
    return (
      <main className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
        <BlogTopBar rightHref="/blog" rightLabel="Back to blog" />
        <div className="container mx-auto max-w-4xl px-4 py-10 space-y-6">
          <h1 className="text-3xl font-bold text-gray-900">Post not found</h1>
          <Link href="/blog" className="text-teal-700 font-semibold hover:text-teal-900">
            Back to blog
          </Link>
        </div>
      </main>
    );
  }

  const post = await postRes.json();
  const guide = blogGuides[post.slug];
  const initialComments = commentsRes.ok ? await commentsRes.json() : [];
  const url = `${SITE_URL}/blog/${post.slug}`;
  const coverUrl = resolveImageUrl(post.image_url);
  const jsonLdImageUrl = coverUrl || `${url}/opengraph-image`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: stripHtml(guide?.description || post.seo_description || post.excerpt || post.title),
    image: [jsonLdImageUrl],
    datePublished: post.published_at || undefined,
    dateModified: post.updated_at || post.published_at || undefined,
    author: post.author_name
      ? { '@type': 'Person', name: post.author_name }
      : { '@type': 'Organization', name: 'GlucoForager' },
    publisher: {
      '@type': 'Organization',
      name: 'GlucoForager',
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/images/logo.png` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <BlogTopBar rightHref="/" rightLabel="Back to home" />
      <div className="container mx-auto max-w-5xl px-4 py-10">
        <div className="min-w-0 space-y-6">
          <div className="flex items-center justify-between gap-6 flex-wrap">
            <Link href="/blog" className="text-teal-700 font-semibold hover:text-teal-900">
              ← Blog
            </Link>
            <BlogShare title={post.title} url={url} />
          </div>

          <BlogCoverImage title={post.title} imageUrl={resolveImageUrl(post.image_url)} aspect="16/9" roundedClass="rounded-2xl" />

          <header className="space-y-3">
            <h1 className="text-4xl font-bold text-gray-900">{post.title}</h1>
            <div className="flex items-center gap-3 text-sm text-gray-600">
              {post.author_name ? <span>By {post.author_name}</span> : null}
              {post.published_at ? <span>{formatDMY(post.published_at)}</span> : null}
            </div>
            {guide || post.excerpt ? <p className="text-lg text-gray-700">{guide?.description || stripHtml(post.excerpt)}</p> : null}
          </header>

          {guide ? (
            <nav aria-label="Related meal planning guides" className="rounded-xl bg-teal-50 p-4">
              {post.slug === 'blood-sugar-friendly-breakfast' ? (
                <p className="mb-3 text-gray-800">
                  For breakfast now, try spinach and scrambled eggs or Greek yoghurt with berries and nuts.
                  For tomorrow, mix overnight oats tonight and refrigerate them until morning.
                </p>
              ) : null}
              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-teal-800">
                {Object.entries(blogGuides).filter(([slug]) => slug !== post.slug).map(([slug, related]) => (
                  <li key={slug}><Link className="underline" href={`/blog/${slug}`}>{related.label}</Link></li>
                ))}
                <li><Link className="underline" href="/recipes?meal=breakfast">Browse breakfast recipes</Link></li>
              </ul>
            </nav>
          ) : null}

          <article className="space-y-4 text-[17px]">
            <BlogImageFallback />
            {renderContent(post.content)}
          </article>

          <BlogComments slug={post.slug} initialComments={initialComments} />
        </div>
      </div>
    </main>
  );
}
