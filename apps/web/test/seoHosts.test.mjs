import assert from 'node:assert/strict';
import test from 'node:test';
import {moduleUrl} from './loadTypescript.mjs';

const production = 'https://auto1.ge';
const staging = 'https://staging.example';
process.env.AUTO1_PUBLIC_SITE_URL = production;
process.env.AUTO1_STAGING_SITE_URL = staging;

const {isIndexableHost, sitemapEntries} = await import(moduleUrl(new URL('../src/lib/seo.ts', import.meta.url)));
const {publicFormPost} = await import(moduleUrl(new URL('../src/lib/publicFormPost.ts', import.meta.url)));

test('indexing requires the enabled production host and maps language alternatives to it', () => {
  process.env.AUTO1_INDEXABLE = 'true';
  assert.equal(isIndexableHost('auto1.ge'), true);
  for (const host of ['staging.example', 'auto1.ge.test', 'localhost', null]) {
    assert.equal(isIndexableHost(host), false);
  }
  const entries = sitemapEntries('/search');
  assert.ok(entries.includes('<loc>https://auto1.ge/en/search</loc>'));
  assert.ok(entries.includes('hreflang="x-default" href="https://auto1.ge/search"'));
  process.env.AUTO1_INDEXABLE = 'false';
  assert.equal(isIndexableHost('auto1.ge'), false);
});

test('only same-host form requests from the two configured origins reach Core', async t => {
  const forwarded = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status:204}));
  for (const [host, origin, expected] of [
    ['auto1.ge', production, 204], ['staging.example', staging, 204],
    ['auto1.ge', staging, 403], ['staging.example', production, 403],
    ['other.example', 'https://other.example', 403], ['auto1.ge', 'http://auto1.ge', 403],
  ]) {
    const request = new Request('http://localhost:3000/api/v1/enquiries', {
      method:'POST', headers:{host, origin, 'content-type':'application/json'}, body:'{}',
    });
    assert.equal((await publicFormPost(request, '/api/v1/enquiries')).status, expected);
  }
  assert.equal(forwarded.mock.callCount(), 2);
});

test('standalone web forwards all four public forms with the external host', async t => {
  const forwarded = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status:204}));
  for (const name of ['analytics/events', 'site-statistics/visit', 'enquiries', 'subscriptions']) {
    const path = '/api/v1/' + name;
    const request = new Request('http://localhost:3000' + path, {
      method:'POST', headers:{host:'auto1.ge', origin:production, 'content-type':'application/json'}, body:'{}',
    });
    assert.equal((await publicFormPost(request, path)).status, 204, path);
  }
  assert.equal(forwarded.mock.callCount(), 4);
});
