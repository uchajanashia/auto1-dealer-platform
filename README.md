# AUTO1 Dealer Platform

A Georgian dealer workspace and public vehicle catalog built around one important boundary: **imported auction inventory is not automatically a public listing**. Dealers decide what to publish, retain their own edits, and keep exclusions and hidden/deleted vehicles suppressed after later imports.

**[Open the browser preview](https://uchajanashia.github.io/auto1-dealer-platform/)** · [Architecture and business rules](ARCHITECTURE.md) · [Verification and limits](VERIFICATION.md)

This repository contains the actual application source: a Next.js storefront, a React administration app, a Spring Boot Core API and a separate Manheim connector with its own database. The browser preview imports the original `SourceInventory` and `ImportRules` components; its small API adapter uses explicitly invented records and memory-only state. It is a focused UI preview, not a hosted backend or a live auction feed.

## What is implemented

- Public catalog with URL-based filtering, paging, vehicle detail/gallery/video, pricing breakdowns, enquiries, subscription requests, CMS content, media, and sitemap/robots routes.
- Owner/admin/manager/analyst roles, server sessions, CSRF, optimistic revisions, audit records and reversible publication transitions.
- Independent source inventory with explicit publication, dealer edit preservation, exclusion/restore and per-item bulk results.
- Saved automation with grouped make/model/year filters and price/mileage/vehicle conditions; preview before enabling publication; exclusion/hide precedence and suppression of previously hidden/deleted listings.
- Manheim import history, scheduling, encrypted credential storage, reconnect handling, normalized source events and persistent import state.

The Copart, IAA and analytics modules are scaffolding. They are included to make the architecture honest, not as completed integrations. The browser reconnect extension is experimental; it is not required for the synthetic demo.

## Explore the storefront

The [catalog demo](apps/web/DISCOVERY.md) runs locally with 200 synthetic listings. Try the Georgian, English and Russian model pages, popular searches, browser-local bookmarks and bilingual buyer comparisons. The demo does not contact an auction or send notifications.

## Try the public preview locally

Requires Node.js 22.18+ (Node 24 LTS is suitable). Dependencies are pinned in the lockfiles.

```sh
npm ci
npm run demo:dev
```

Open the Vite URL. Try filtering Toyota, opening vehicle details, publishing an unlinked vehicle, creating a filtered rule and previewing its effect, or excluding selected inventory. Reload resets the invented records. The published tab is a small preview projection; the full listing editor and storefront are available in the full app below.

```sh
npm run demo:build
npm run test:demo
```

`docs/` is the committed static output. GitHub Pages should serve the `main` branch `/docs` folder. Asset paths are relative, so the build works below a repository subpath. No backend endpoint is contacted by this preview; unknown fetches fail closed inside the adapter. API validation, authentication, durable storage and scheduling are demonstrated by the actual backend tests and local runner, not by this adapter.

## Run the full application with synthetic inventory

The tested native runner needs Java 21, Node.js 22.18+ and an unpacked MySQL 8.4 distribution containing `bin/mysqld` and `bin/mysql`. It initializes a **new database directory**, chooses unused backend ports, starts the actual Core and connector JARs, imports from a loopback synthetic upstream, exercises the backend workflows, and opens the original admin and storefront against that Core.

From PowerShell:

```powershell
npm ci
.\mvnw.cmd -B -ntp -pl services/core-api,services/connector-manheim -am package -DskipTests
$env:MYSQL_BASEDIR = 'C:\tools\mysql-8.4'
npm run demo:full
```

The default URLs are `http://127.0.0.1:5373` (admin) and `http://127.0.0.1:3035` (storefront). Synthetic login information is written to ignored `.tools/DEMO-ACCESS.txt`. Do not enter a real auction account. Keep the terminal open; Ctrl+C stops only the processes owned by this run. Existing MySQL instances and data directories are not used. Run folders remain under ignored `.tools/manheim-runs/` for local diagnostics.

Set `AUTO1_DEMO_ADMIN_PORT` and `AUTO1_DEMO_WEB_PORT` to choose other free ports. The runner refuses occupied frontend ports. The integration setup takes a few minutes and fails before showing the app if its backend assertions fail.

## Docker deployment path

The supplied compose stack has MySQL, RabbitMQ, Core, connector services, Next.js, and an Nginx-served admin UI. It is a local deployment configuration, not a production security baseline. The Docker daemon was initially unavailable; it became available later, but container startup is **not claimed as verified** in this record.

```powershell
.\infra\new-local-env.ps1
.\infra\set-local-owner.ps1
docker compose --profile apps up --build -d
```

This creates the infrastructure and an empty app, not a synthetic seeded Docker demo. The default connector is unavailable until its service key, encryption key and authorized provider configuration are supplied. Use the native runner above for the verified, isolated synthetic source workflow. Never copy production `.env` files into this repository. `docker compose down` stops the stack without deleting its volumes.

## Verify

```powershell
npm ci
npm --prefix contracts ci
npm run test:frontend
npm run test:demo
npm run build --workspace=@auto1/admin
npm run build --workspace=@auto1/web -- --webpack
.\mvnw.cmd -B -ntp -pl services/core-api,services/connector-manheim -am test
$env:MYSQL_BASEDIR = 'C:\tools\mysql-8.4'
node quality/mysql-manheim-smoke.mjs
```

GitHub Actions runs the portable tests and builds on Node 24 and Java 21 for pushes and pull requests. [The first hosted run passed](https://github.com/uchajanashia/auto1-dealer-platform/actions/runs/43736326546) for source `22714744188f`, including clean lockfile installs, frontend/preview tests and builds, and Core/Manheim Maven verification. The native MySQL integration remains a separate local check.

The last command requires the packaged service JARs from the full-run instructions. [VERIFICATION.md](VERIFICATION.md) records the checked scope, source adjustments and remaining limitations.

## Publication scope

This is a curated source snapshot, without original Git history, database dumps, uploads, logs, local credentials, live account probes, or installed dependencies. UI media under `apps/web/public` is the existing project asset set; stock-video attribution is retained in `apps/web/public/assets/home/SOURCES.md`. Public company copy/branding is retained as application content. It does not establish any affiliation or grant rights to reuse third-party marks or media.

No production deployment, live account connectivity, real inventory completeness or production security certification is claimed. Uploaded media uses local storage; backup, scaling, TLS, shared media, operational monitoring and authorized provider setup remain deployment work.

## ქართულად

ეს არის AUTO1-ის რეალური დილერის პლატფორმის კოდი: საჯარო კატალოგი, ადმინისტრირება, Core API და ცალკე Manheim კონექტორი. მთავარი ლოგიკა — იმპორტი და საიტზე გამოქვეყნება განცალკევებულია; დილერის ცვლილება, გამონაკლისი და დამალვა შემდგომ იმპორტზე არ იკარგება.

საჯარო დემოში გამოყენებულია არსებული მარაგისა და წესების UI და მხოლოდ გამოგონილი ჩანაწერები. სრული აპი, რეალური MySQL-ით და სინთეტიკური აუქციონით, ეშვება `npm run demo:full` ბრძანებით ზემოთ აღწერილი მომზადების შემდეგ. რეალურ მომხმარებლებს, პაროლებსა და აუქციონის მონაცემებს ეს რეპოზიტორია არ შეიცავს.
