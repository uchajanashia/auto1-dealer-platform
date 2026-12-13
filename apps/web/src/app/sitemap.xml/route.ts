import {siteUrl,sitemapMaxChunks,validSitemapPage,sitemapResponse} from "../../lib/seo";
const coreUrl = process.env.CORE_API_URL ?? "http://127.0.0.1:8080";
const pageSize = 1000;

type SitemapPage = { total: number; page: number; size: number; items: unknown[] };

async function getPage(page: number): Promise<SitemapPage | null> {
  try {
    const response = await fetch(new URL(`/api/v1/catalog/sitemap?page=${page}&size=1`, coreUrl), {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const result: unknown = await response.json();
    if (!validSitemapPage(result,page,1)) return null;
    return result as SitemapPage;
  } catch {
    return null;
  }
}

function xml(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400",
    },
  });
}

export async function GET() {
  const firstPage = await getPage(0);
  if (!firstPage) return sitemapResponse("Sitemap data is temporarily unavailable.", 503);
  const chunks = Math.ceil(firstPage.total / pageSize);
  if(chunks>sitemapMaxChunks)return sitemapResponse("Sitemap limit exceeded.",503);
  const sitemaps = ["/sitemap/pages.xml", ...Array.from({ length: chunks }, (_, page) => `/sitemap/vehicles/${page}`)];
  const entries = sitemaps.map((path) => `<sitemap><loc>${siteUrl}${path}</loc></sitemap>`).join("");
  return xml(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</sitemapindex>`);
}
