import {sitemapEntries,validSitemapPage,sitemapResponse} from "../../../../lib/seo";
const pageSize = 1000;
const coreUrl = process.env.CORE_API_URL ?? "http://127.0.0.1:8080";

type SitemapItem = { id: string; updatedAt: string };
type SitemapPage = { items: SitemapItem[]; total: number; page: number; size: number };

export async function GET(_request: Request, context: { params: Promise<{ page: string }> }) {
  const rawPage = (await context.params).page;
  if (!/^(0|[1-9]\d{0,3})$/.test(rawPage)) return new Response("Not found", { status: 404 });
  const page = Number(rawPage);
  try {
    const response = await fetch(new URL(`/api/v1/catalog/sitemap?page=${page}&size=${pageSize}`, coreUrl), {
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return new Response("Vehicle sitemap data is temporarily unavailable.", { status: 503, headers: { "Retry-After": "60" } });
    const result: SitemapPage = await response.json();
    if (!validSitemapPage(result,page,pageSize)) {
      return sitemapResponse("Vehicle sitemap data is invalid.",503);
    }
    const entries = result.items.map((item) => {
      if (!item || !/^[a-f0-9-]{36}$/i.test(item.id)) return "";
      const lastmod = Number.isNaN(Date.parse(item.updatedAt)) ? "" : `<lastmod>${new Date(item.updatedAt).toISOString()}</lastmod>`;
      return sitemapEntries(`/details/${encodeURIComponent(item.id)}`,lastmod);
    }).filter(Boolean).join("");
    return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${entries}</urlset>`, {
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400" },
    });
  } catch {
    return new Response("Vehicle sitemap data is temporarily unavailable.", { status: 503, headers: { "Retry-After": "60" } });
  }
}
