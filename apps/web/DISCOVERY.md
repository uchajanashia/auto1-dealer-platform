# Vehicle discovery

The standalone storefront includes model pages, localized canonicals and language links, a public ranking, and browser-local saves. From the repository root with Node 24 installed, run the following commands.

```sh
npm ci
npm run build --workspace=@auto1/web -- --webpack
node quality/discovery-demo.mjs
```

Open [models](http://127.0.0.1:3247/models), [popular searches](http://127.0.0.1:3247/popular), [saved vehicles and filters](http://127.0.0.1:3247/saved) or a [comparison](http://127.0.0.1:3247/en/blog/rav4-vs-cr-v). The local service on port 3248 supplies synthetic records, matching filters and a sample ranking. Its responses stay separate from the dealer preview and the Java services. Stop the demo with Ctrl+C.

## Behavior

- A model enters the sitemap when it is in the directory and available in the catalog. An exact make and model search points to the model's canonical URL. Additional filters, saved lists and preview hosts are excluded from indexing.
- Recent searches require analytics consent. Withdrawing consent clears recent criteria. Explicit bookmarks stay in the current browser until removed or its data is cleared.
- The ranking uses the public catalog's popular models endpoint or a server-side aggregate file named `.popular-models.json` in AUTO1_JOURNAL_DIR. The file contains a Unix time in seconds in `generated` and an array of up to 50 make and model pairs in `models`. If the file is missing or stale, the page shows a catalog selection without rank numbers. The fixture has no real visitor data.
- Select a saved filter to open from the installed app icon. The launch page accepts only existing local searches. Removing a pinned search restores the catalog. Install help is always accessible on the saved page. The reminder is limited to once a week.
- [Automatic browser alerts](../../infra/browser-alerts/README.md) are disabled in the demo. Use the manual test on your own device after granting permission. Worker tests use synthetic devices and mock delivery.

## Verify locally

Keep the demo running. The Python checks require requests and lxml.

```sh
python quality/discovery-check.py
python quality/journal-seo.py 3247
node --test quality/discovery-host.test.mjs
npm --prefix infra/browser-alerts ci
npm --prefix infra/browser-alerts test
node infra/browser-alerts/capacity.mjs
```
