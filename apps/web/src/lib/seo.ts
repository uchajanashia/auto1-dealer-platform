import {localizedHref,locales,pageLocales} from "./locale";
const productionOrigin = "https://auto1.ge";
export const siteUrl = new URL(process.env.AUTO1_PUBLIC_SITE_URL ?? productionOrigin).origin;

export function isIndexableHost(host: string | null) {
  const authority = host?.toLowerCase();
  return process.env.AUTO1_INDEXABLE === "true" && siteUrl === productionOrigin &&
    (authority === "auto1.ge" || authority === "auto1.ge:443");
}

export function sitemapEntries(path: string, lastmod = "") {
  const languages=pageLocales(path);
  const href = (locale: (typeof locales)[number]) => xmlText(siteUrl + localizedHref(path, locale));
  const alternate = (lang: string, url: string) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${url}"/>`;
  const alternates = languages.map(locale => alternate(locale, href(locale))).join("") + alternate("x-default", href("ka"));
  return languages.map(locale => `<url><loc>${href(locale)}</loc>${lastmod}${alternates}</url>`).join("");
}
export const sitemapPageSize = 1000;
export const sitemapMaxChunks = 10000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function jsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function xmlText(value: string): string {
  return value.replace(/[<>&"']/g, character => ({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&apos;"}[character]!));
}

export function sitemapResponse(body: string, status = 200): Response {
  return new Response(body, {status, headers: {
    "Content-Type": status === 200 ? "application/xml; charset=utf-8" : "text/plain; charset=utf-8",
    "Cache-Control": status === 200 ? "public, max-age=300, s-maxage=300, stale-while-revalidate=86400" : "no-store",
    ...(status === 503 ? {"Retry-After":"60"} : {}),
  }});
}

export type SitemapItem = {id: string; updatedAt: string};
export function validSitemapPage(value: unknown, page: number, size: number): value is {items:SitemapItem[];total:number;page:number;size:number} {
  if(!value || typeof value!=="object")return false;
  const data=value as Record<string,unknown>;
  if(data.page!==page||data.size!==size||!Number.isSafeInteger(data.total)||Number(data.total)<0||Number(data.total)>sitemapMaxChunks*sitemapPageSize||!Array.isArray(data.items)||data.items.length>size)return false;
  if(data.items.length>Math.max(0,Number(data.total)-page*size))return false;
  const seen=new Set<string>();
  return data.items.every(item=>{
    if(!item||typeof item.id!=="string"||!uuid.test(item.id)||seen.has(item.id)||typeof item.updatedAt!=="string"||!/^\d{4}-\d{2}-\d{2}T/.test(item.updatedAt)||Number.isNaN(Date.parse(item.updatedAt)))return false;
    seen.add(item.id);return true;
  });
}

export function organizationStructuredData(company:{name:string;phone:string;email:string;address:string}, description:string) {
  return {"@context":"https://schema.org","@graph":[
    {"@type":"AutoDealer","@id":siteUrl+"/#organization",name:company.name,url:siteUrl+"/",logo:siteUrl+"/assets/logo_AUTO1.png",telephone:company.phone,email:company.email,address:company.address,description},
    {"@type":"WebSite","@id":siteUrl+"/#website",url:siteUrl+"/",name:company.name,inLanguage:[...locales],publisher:{"@id":siteUrl+"/#organization"}},
  ]};
}
