const DAY = 24 * 60 * 60 * 1000;

export type AuctionTiming = {
  auctionEndTime?: string | null;
  auctionWaitingUntil?: string | null;
  auctionState?: "ACTIVE" | "WAITING_UPDATE" | null;
  serverTime?: string | null;
};

export function auctionClock(end: number, now: number, waitingUntil: number | null, waitingState: boolean) {
  if (!Number.isFinite(end) || !Number.isFinite(now)) return null;
  const reviewEnd = end + DAY;
  const cutoff = waitingUntil !== null && Number.isFinite(waitingUntil) && waitingUntil > end
    ? Math.min(waitingUntil, reviewEnd)
    : waitingState ? reviewEnd : null;
  if (now < end && !waitingState) return { state: "active", target: end } as const;
  if (cutoff === null) return { state: "ended", target: end } as const;
  if (now >= cutoff) return { state: "waiting-over", target: cutoff, cutoff } as const;

  return { state: "waiting", target: cutoff, cutoff } as const;
}
