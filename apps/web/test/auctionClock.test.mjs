import assert from "node:assert/strict";
import test from "node:test";
import { moduleUrl } from "./loadTypescript.mjs";

const { auctionClock } = await import(moduleUrl(new URL("../src/lib/auctionClock.ts", import.meta.url)));
const day = 24 * 60 * 60 * 1000;
const expiry = Date.parse("2026-12-09T08:30:00Z");
const cutoff = expiry + day;

test("changes from auction time to a separate 24-hour check at expiry", () => {
  assert.deepEqual(auctionClock(expiry, expiry - 1, cutoff, false), { state: "active", target: expiry });
  assert.deepEqual(auctionClock(expiry, expiry, cutoff, false), { state: "waiting", target: expiry + day, cutoff });
  assert.deepEqual(auctionClock(expiry, cutoff, null, true), { state: "waiting-over", target: cutoff, cutoff });
  assert.deepEqual(auctionClock(expiry, cutoff, expiry + 7 * day, true), { state: "waiting-over", target: cutoff, cutoff });
  assert.deepEqual(auctionClock(expiry, expiry, expiry + 1, true), { state: "waiting", target: expiry + 1, cutoff: expiry + 1 });
});

test("closes exactly at 24 hours without starting another window", () => {
  assert.deepEqual(auctionClock(expiry, cutoff - 1, cutoff, true), { state: "waiting", target: cutoff, cutoff });
  assert.deepEqual(auctionClock(expiry, cutoff, cutoff, true), { state: "waiting-over", target: cutoff, cutoff });
  assert.deepEqual(auctionClock(expiry, cutoff + 1, cutoff + day, true), { state: "waiting-over", target: cutoff, cutoff });
});

test("legacy auction times never imply a waiting period and invalid times have no clock", () => {
  assert.deepEqual(auctionClock(expiry, expiry, null, false), { state: "ended", target: expiry });
  assert.equal(auctionClock(NaN, expiry, cutoff, true), null);
  assert.equal(auctionClock(expiry, NaN, cutoff, true), null);
});
