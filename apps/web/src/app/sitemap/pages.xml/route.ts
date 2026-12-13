import {activeModels} from "../../../lib/modelDirectory";
import {getJournal} from "../../../lib/journal/read";

import {getCatalogOptions} from "../../../lib/catalog";
import {availableMakes,makePath} from "../../../lib/catalogSeo";
import {sitemapEntries} from "../../../lib/seo";
export async function GET() {
  const [articles,options]=await Promise.all([getJournal(),getCatalogOptions()]);
  const paths=["", "/search", "/electric", "/brands", "/models", "/popular", ...activeModels(options).map(m=>m.path), ...availableMakes(options).map(makePath), "/services", "/blog", "/about", "/contact"];
  const entries = paths.map(path=>sitemapEntries(path||"/")).join("")+
    articles.map(a=>sitemapEntries("/blog/"+a.slug,a.modified?"<lastmod>"+a.modified+"</lastmod>":"")).join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${entries}</urlset>`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400" },
  });
}
