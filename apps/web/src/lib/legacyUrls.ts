import catalogFilters from "./legacy-catalog-filters.json";
import { localizedHref, type Locale } from "./locale";

// These IDs come from the public make selector and its per-make model lists on auto1.ge.
const makes: Record<string, { name: string; models: Record<string, string> }> = catalogFilters;
const oldPages = new Map([
  ["/index.php", "/"], ["/index.html", "/"], ["/search.php", "/search"], ["/contact.php", "/contact"],
]);
const oldLanguages = new Map<string, Locale>([["ge", "ka"], ["en", "en"], ["ru", "ru"]]);

export function legacyDestination(pathname: string, original: URLSearchParams): string | null {
  const path = pathname.replace(/\/$/, "") || "/";
  const page = oldPages.get(path) ?? path;
  if (!["/", "/search", "/contact"].includes(page) && !/^\/details\/\d+$/.test(page)) return null;

  const params = new URLSearchParams(original);
  let changed = oldPages.has(path);
  let locale: Locale = "ka";
  const languages = params.getAll("lang");
  const language = languages.length === 1 && oldLanguages.get(languages[0]);
  if (language) {
    locale = language;
    params.delete("lang");
    changed = true;
  }
  if (page === "/search") {
    for (const [oldKey, key] of [["s", "q"], ["year_min", "yearMin"], ["year_max", "yearMax"]]) {
      const values = params.getAll(oldKey);
      if (values.length !== 1 || params.has(key)) continue;
      params.delete(oldKey);
      if (values[0]) params.set(key, values[0]);
      changed = true;
    }
    const [makeId] = params.getAll("make");
    if (/^\d+$/.test(makeId ?? "") && params.getAll("make").length === 1 && Object.hasOwn(makes, makeId)) {
      const make = makes[makeId];
      const models = params.getAll("model");
      if (models.length === 0 || (models.length === 1 && /^\d+$/.test(models[0]) && Object.hasOwn(make.models, models[0]))) {
        params.set("make", make.name);
        if (models.length) params.set("model", make.models[models[0]]);
        changed = true;
      }
    }
  }
  if (!changed) return null;
  const query = params.toString();
  return localizedHref(page, locale) + (query ? "?" + query : "");
}
