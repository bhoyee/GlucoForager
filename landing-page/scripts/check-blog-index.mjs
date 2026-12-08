import assert from 'node:assert/strict';

const origin = new URL(process.argv[2] || 'http://localhost:5173');
async function read(path) {
  const response = await fetch(new URL(path, origin));
  assert.ok(response.ok, `${path} returned ${response.status}`);
  return response.text();
}

const xml = await read('/sitemap.xml');
const isArticle = (path) => /^\/blog\/[^/]+$/.test(path);
const sitemapPaths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((match) => new URL(match[1]).pathname)
  .filter(isArticle);
assert.ok(sitemapPaths.length, 'The sitemap contains no blog posts');
assert.equal(new Set(sitemapPaths).size, sitemapPaths.length, 'Duplicate posts in the sitemap');

const indexPaths = new Set();
let page = 1;
while (true) {
  const url = page === 1 ? '/blog' : `/blog?page=${page}`;
  const html = await read(url);
  const pages = html.replace(/<!--[\s\S]*?-->/g, '').match(/Page (\d+) of (\d+)/);
  const paths = new Set([...html.matchAll(/href="(\/blog\/[^"?#]+)"/g)].map((match) => match[1]).filter(isArticle));
  assert.ok(paths.size, `${url} has no post links`);
  const blog = [...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)]
    .map((match) => JSON.parse(match[1]))
    .find((data) => data['@type'] === 'Blog');
  assert.ok(blog, `${url} is missing its Blog structured data`);
  const listedPaths = blog.blogPost.map((post) => new URL(post.url).pathname);
  assert.deepEqual(listedPaths.sort(), [...paths].sort(), `${url} has missing or duplicate post entries`);
  for (const path of paths) {
    assert.ok(!indexPaths.has(path), `${path} appears on multiple blog index pages`);
    indexPaths.add(path);
  }
  if (!pages || page >= Number(pages[2])) break;
  assert.equal(Number(pages[1]), page, `${url} served a different page`);
  page += 1;
}

assert.deepEqual([...indexPaths].sort(), sitemapPaths.sort());
console.log(`Verified ${indexPaths.size} blog posts across ${page} index pages and the sitemap.`);
