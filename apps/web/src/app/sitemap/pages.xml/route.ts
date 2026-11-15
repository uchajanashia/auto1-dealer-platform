import {getSiteContent} from "../../../lib/siteContent";
import {blogArticlesFromValues} from "../../../lib/blog";

const siteUrl = "https://auto1.ge";
export async function GET() {
  const articles=blogArticlesFromValues((await getSiteContent()).values);
  const paths=["", "/search", "/brands", "/services", "/blog", ...articles.map(article=>`/blog/${article.slug}`), "/about", "/contact"];
  const entries = paths.map((path) => `<url><loc>${siteUrl}${path}</loc></url>`).join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400" },
  });
}
