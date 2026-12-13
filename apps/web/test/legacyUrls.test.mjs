import assert from "node:assert/strict";
import test from "node:test";
import { moduleUrl } from "./loadTypescript.mjs";

const { legacyDestination } = await import(moduleUrl(new URL("../src/lib/legacyUrls.ts", import.meta.url)));
function destination(input) {
  const url = new URL(input, "https://auto1.ge");
  return legacyDestination(url.pathname, url.searchParams);
}

test("legacy language, canonical public paths and verified filter IDs are converted together", () => {
  assert.equal(destination("/index.php?lang=ge"), "/");
  assert.equal(destination("/contact.php?lang=ru"), "/ru/contact");
  assert.equal(destination("/search/?make=81&model=2711&lang=en&year_min=2020&utm_source=archive"),
    "/en/search?make=Mercedes-Benz&model=EQB250%2B&utm_source=archive&yearMin=2020");
  assert.equal(destination("/search/?make=65&model=1221"), "/search?make=Lamborghini&model=Urus");
  assert.equal(destination("/search.php?s=BMW&year_max=2024"), "/search?q=BMW&yearMax=2024");
});

test("current URLs, unknown IDs and unrelated endpoints are not remapped", () => {
  for (const path of ["/search", "/search?make=Porsche&model=911", "/search?make=65&model=2711",
    "/search?make=81&make=65", "/details/56787", "/details.php?id=56787",
    "/api/test?lang=en", "/contact?lang=../admin", "/ru/search?lang=en"]) {
    assert.equal(destination(path), null, path);
  }
});
