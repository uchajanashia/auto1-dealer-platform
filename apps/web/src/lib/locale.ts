export const locales = ["ka", "en", "ru"] as const;
export type Locale = (typeof locales)[number];
export function isLocale(value: unknown): value is Locale {return locales.includes(value as Locale);}
export function localeRoute(path: string): {locale:Locale; path:string} {
  const match = path.match(/^\/(ka|en|ru)(?=\/|$)/);
  return {locale:match ? match[1] as Locale : "ka", path:match ? path.slice(match[0].length) || "/" : path};
}
export function localizedHref(href:string, locale:Locale):string {
  if(!href.startsWith("/") || href.startsWith("//"))return href;
  const {path}=localeRoute(href.split(/[?#]/,1)[0]);
  if(!/^\/(?:$|search(?:\/|$)|electric(?:\/|$)|details(?:\/|$)|brands(?:\/|$)|about(?:\/|$)|services(?:\/|$)|contact(?:\/|$)|(?:blog|models|popular|saved)(?:\/|$))/.test(path))return href;
  const suffix=href.slice(href.split(/[?#]/,1)[0].length);
  return (locale === "ka" ? path : "/"+locale+(path==="/"?"":path))+suffix;
}
// Only the three original guides have Russian editions.
const translatedGuides = new Set(["daunagebeli-avtomobilis-shercheva","manqanebis-dzieba-filtrebit","vin-kodi-da-misi-sazghvrebi"]);
export function pageLocales(path:string):readonly Locale[] {
  const match=localeRoute(path.split(/[?#]/,1)[0]).path.match(/^\/blog\/([^/]+)$/);
  return match && !translatedGuides.has(match[1]) ? ["ka","en"] : locales;
}
export function languageAlternates(path:string, locale:Locale) {
  return {canonical:localizedHref(path,locale),languages:{ka:localizedHref(path,"ka"),en:localizedHref(path,"en"),...(pageLocales(path).includes("ru")?{ru:localizedHref(path,"ru")} : {}),"x-default":localizedHref(path,"ka")}};
}
