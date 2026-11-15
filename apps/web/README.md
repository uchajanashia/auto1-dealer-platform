# Public web

Next.js / React / TypeScript. Run from repository root: `npm run dev:web`. Production: `npm run build --workspace=@auto1/web`, then `npm run start --workspace=@auto1/web`. The launcher prepares static assets for Next's standalone output; optional `-- --port 3001 --hostname 127.0.0.1` changes its listener.

Server-only `CORE_API_URL` defaults to `http://127.0.0.1:8080`. Never use a `NEXT_PUBLIC` variable for source credentials.

Implemented: responsive AUTO1 home, searchable/paginated published catalog, vehicle details, about and contact pages. Filters cover make/model, year, price with currency, mileage, fuel, transmission, drivetrain, location, source, text and available video. Conditions and sort persist in URLs and the explicit detail return link. Price sorting requires a currency; unknown values remain distinct from zero. Unpublished or missing vehicles return 404. Public API reads are uncached so publication changes appear on the next request.

Desktop uses a separate filter panel; mobile uses an expandable panel with a visible search action. Cards show comparison facts with readable type and large touch targets. A changed but unapplied filter is identified. The design follows familiar vehicle-marketplace discovery while retaining AUTO1's navy identity. Company facts come from the official AUTO1 website; see [the evidence and verification report](../../VERIFICATION.md).

Direct HTTP(S) MP4/WebM media is supported when a listing has a genuine video URL. Video loads on demand, only one player runs at a time, and navigation releases playback. Photos remain the fallback when video is absent. No invented footage or synthetic stock is published to the real catalog.

Verification includes TypeScript/build, seven filter/media helper tests and manual in-app browser checks against real Core and isolated synthetic MySQL. The updated automated browser smoke has not been executed against this final redesign. The status report records the exact scope and measured 100k-catalog performance.

Implemented since the original foundation: vehicle photo galleries, administrator-managed uploads/media library, editable company content, contact enquiries and subscription requests, visit/vehicle counters, canonical/robots/sitemap support, and Manheim-CDN responsive image optimization. The image optimizer is restricted to the verified Manheim host; other hosts retain the direct image fallback.

Remaining: multilingual/structured SEO, favorites, automatic CRM synchronization and production-grade shared media/CDN storage. Uploaded files currently use local storage; production media durability is not established.
