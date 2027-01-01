const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8010').replace(/\/+$/, '');

export const revalidate = 60;

function lastChanged(post, fallback) {
  const times = [post?.published_at, post?.updated_at].map((d) => Date.parse(d || '')).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : fallback;
}

export default async function sitemap() {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.glucoforager.com').replace(/\/+$/, '');
  const now = new Date();

  const routes = [
    '/',
    '/features',
    '/pricing',
    '/download',
    '/contact',
    '/careers',
    '/blog',
    '/recipes',
    '/carb-checker',
    '/privacy-policy',
    '/terms',
    '/cookie-policy',
    '/sitemap',
  ];

  const staticEntries = routes.map((path) => ({
    url: `${siteUrl}${path}`,
    lastModified: now,
    changeFrequency: path === '/' ? 'weekly' : 'monthly',
    priority: path === '/' ? 1 : 0.6,
  }));

  try {
    const pageSize = 50;
    const blogEntries = new Map();
    let pageCount = 1;

    for (let page = 1; page <= pageCount; page += 1) {
      const response = await fetch(`${API_URL}/api/blog/posts?page=${page}&page_size=${pageSize}`, {
        next: { revalidate: 60 },
      });
      if (!response.ok) break;
      const data = await response.json();
      if (page === 1) pageCount = Math.max(1, Math.ceil(data.total / pageSize));
      const items = Array.isArray(data?.items) ? data.items : [];
      if (!items.length) break;

      for (const post of items) {
        if (!post?.slug) continue;
        blogEntries.set(post.slug, {
          url: `${siteUrl}/blog/${post.slug}`,
          // Last edit, so search engines notice updated posts (an edit can't predate publishing).
          lastModified: lastChanged(post, now),
          changeFrequency: 'monthly',
          priority: 0.7,
        });
      }

      if (items.length < pageSize) break;
    }

    const recipeEntries = [];
    try {
      const recipeRes = await fetch(`${API_URL}/api/public/recipes/sitemap`, { next: { revalidate: 600 } });
      if (recipeRes.ok) {
        const recipeData = await recipeRes.json();
        for (const recipe of Array.isArray(recipeData?.items) ? recipeData.items : []) {
          if (!recipe?.slug) continue;
          recipeEntries.push({
            url: `${siteUrl}/recipes/${recipe.slug}`,
            lastModified: recipe.updated_at ? new Date(recipe.updated_at) : now,
            changeFrequency: 'monthly',
            priority: 0.7,
          });
        }
      }
    } catch {
      // Recipes are optional in the sitemap; never fail the whole sitemap over them.
    }

    return [...staticEntries, ...blogEntries.values(), ...recipeEntries];
  } catch {
    return staticEntries;
  }
}
