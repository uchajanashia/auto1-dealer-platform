"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { auctionClock, type AuctionTiming } from "../lib/auctionClock";
import type { Locale } from "../lib/locale";
import "./auction-countdown.css";
import "./auction-waiting.css";

const labels = {
  ka: {
    left: "დარჩენილი დრო", day: "დღე", ends: "სრულდება", zone: "თბილისი", ended: "დასრულდა",
    waiting: "განახლების მომლოდინე", window: "შემოწმების ფანჯარა", cutoff: "შემოწმების ბოლო ვადა",
    waitingOver: "შემოწმების ვადა დასრულდა",
    expired: "აუქციონის დასრულებიდან 24 საათი გავიდა. ამ ლოტის შემოწმება დასრულდა.",
    explanation: "აუქციონი დასრულდა. მომდევნო 24 საათის განმავლობაში ვამოწმებთ, გამოჩნდა თუ არა ახალი შეთავაზება. ტაიმერი შემოწმების დასრულებამდე დარჩენილ დროს აჩვენებს.",
    help: "ახალ შეთავაზებას 24 საათის განმავლობაში ვამოწმებთ. მანქანა ძიებაში დადასტურებული შეთავაზებით დაბრუნდება.",
  },
  en: {
    left: "Time left", day: "d", ends: "Ends", zone: "Tbilisi", ended: "Ended",
    waiting: "Awaiting update", window: "Check window", cutoff: "Checks end",
    waitingOver: "Checking period ended",
    expired: "The 24-hour relisting check has ended.",
    explanation: "The auction has ended. We check for a new offer for 24 hours. The timer shows how much time remains.",
    help: "We check for a new offer for 24 hours after the auction ends. The car can return to search once a new offer is confirmed.",
  },
  ru: {
    left: "Осталось", day: "д", ends: "Окончание", zone: "Тбилиси", ended: "Завершён",
    waiting: "Ожидает обновления", window: "Окно проверки", cutoff: "Проверки до",
    waitingOver: "Срок проверки истёк",
    expired: "Проверка повторного размещения завершена. С окончания аукциона прошло 24 часа.",
    explanation: "Аукцион завершён. В течение 24 часов мы проверяем, появилось ли новое предложение. Таймер показывает, сколько времени осталось до конца проверки.",
    help: "Мы проверяем новые предложения в течение 24 часов после аукциона. Автомобиль вернётся в поиск после подтверждения нового предложения.",
  },
};

const initialTick = { wall: 0, reveal: 0 };
let tick = initialTick;
let interval: ReturnType<typeof setInterval> | undefined;
let lastRefresh = -Infinity;
const subscribers = new Set<() => void>();
const getInitialTick = () => initialTick;
const getTick = () => tick;

function publishTick(reveal = tick.reveal) {
  tick = { wall: performance.now(), reveal };
  subscribers.forEach(callback => callback());
}

function setClockVisibility() {
  if (interval !== undefined) clearInterval(interval);
  interval = undefined;
  if (document.hidden) return;
  publishTick();
  interval = setInterval(publishTick, 1000);
}

function visibilityChanged() {
  if (!document.hidden) tick = { ...tick, reveal: tick.reveal + 1 };
  setClockVisibility();
}

function subscribe(callback: () => void) {
  subscribers.add(callback);
  if (subscribers.size === 1) {
    document.addEventListener("visibilitychange", visibilityChanged);
    setClockVisibility();
  }
  return () => {
    subscribers.delete(callback);
    if (subscribers.size > 0) return;
    document.removeEventListener("visibilitychange", visibilityChanged);
    clearInterval(interval);
    interval = undefined;
  };
}

function refreshOnce(refresh: () => void) {
  if (document.hidden || performance.now() - lastRefresh < 3000) return;
  lastRefresh = performance.now();
  refresh();
}

const formatTbilisi = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tbilisi", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function displayDate(time: number) {
  const parts = Object.fromEntries(formatTbilisi.formatToParts(time).map(({ type, value }) => [type, value]));
  return parts.day + "." + parts.month + "." + parts.year + " · " + parts.hour + ":" + parts.minute;
}

function LocationPin() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M12 21C8.5 18.1 5 14.2 5 10a7 7 0 1 1 14 0c0 4.2-3.5 8.1-7 11Z"/>
    <circle cx="12" cy="10" r="2.5"/>
  </svg>;
}

function ClockIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>
  </svg>;
}

function WaitingBadge({ locale, remaining, ended, cutoff }: {
  locale: Locale; remaining: string; ended: boolean; cutoff: number;
}) {
  const t = labels[locale];
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"hover" | "focus" | "pinned" | null>(null);
  const open = mode !== null;
  const date = useMemo(() => displayDate(cutoff), [cutoff]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = button.current?.getBoundingClientRect();
      const panel = tip.current;
      if (!anchor || !panel || !anchor.width || anchor.bottom < 0 || anchor.top > window.innerHeight) {
        setMode(null);
        return;
      }
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      const below = height - anchor.bottom;
      const above = anchor.top;
      const flip = below < panel.scrollHeight + 8 && above > below;
      panel.style.maxHeight = Math.max(0, (flip ? above : below) - 8) + "px";
      panel.style.left = Math.max(8, Math.min(anchor.left, width - panel.offsetWidth - 8)) + "px";
      panel.style.top = (flip ? anchor.top - panel.offsetHeight : anchor.bottom) + "px";
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!button.current?.contains(target) && !tip.current?.contains(target)) setMode(null);
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMode(null);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", dismiss);
    };
  }, [open, ended, locale]);

  function leave(next: EventTarget | null) {
    if (next instanceof Node && (button.current?.contains(next) || tip.current?.contains(next))) return;
    setMode(current => current === "hover" ? null : current);
  }

  return <div className="auction-countdown auction-countdown-compact" data-kind="waiting">
    <button ref={button} type="button" className="auction-waiting-trigger"
      aria-label={ended ? t.waitingOver : t.waiting + ", " + t.window + " " + remaining}
      aria-expanded={open} aria-describedby={open ? id : undefined}
      onPointerEnter={event => { if (event.pointerType === "mouse") setMode(current => current ?? "hover"); }}
      onPointerLeave={event => leave(event.relatedTarget)}
      onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setMode("focus"); }}
      onBlur={event => { if (!tip.current?.contains(event.relatedTarget)) setMode(null); }}
      onClick={event => {
        event.stopPropagation();
        setMode(current => current === "pinned" || current === "focus" ? null : "pinned");
      }}>
      <strong role={ended ? undefined : "timer"} aria-live="off">{ended ? t.ended : remaining}</strong>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6.5"/><path d="M8 7v5M8 4v1.5"/>
      </svg>
    </button>
    {open && createPortal(<div ref={tip} id={id} role="tooltip" className="auction-waiting-tip"
      onPointerLeave={event => leave(event.relatedTarget)}>
      <div>
        <strong>{ended ? t.waitingOver : t.waiting}</strong>
        <p>{ended ? t.expired : t.explanation}</p>
        {t.cutoff}<time dateTime={new Date(cutoff).toISOString()}>{date} · {t.zone}</time>
      </div>
    </div>, document.body)}
  </div>;
}

const timedParts = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  .map(value => String(value).padStart(2, "0")).join(":");

export function AuctionCountdown({ auctionEndTime, auctionWaitingUntil, auctionState, serverTime, locale, compact = false }:
  AuctionTiming & { locale: Locale; compact?: boolean }) {
  const router = useRouter();
  const end = auctionEndTime ? Date.parse(auctionEndTime) : NaN;
  const initial = serverTime ? Date.parse(serverTime) : NaN;
  const waitingUntil = auctionWaitingUntil ? Date.parse(auctionWaitingUntil) : null;
  const [anchor, setAnchor] = useState<{ server: number; wall: number } | null>(null);
  const previous = useRef<{ initial: number; state: string; target: number; reveal: number } | null>(null);
  const snapshot = useSyncExternalStore(subscribe, getTick, getInitialTick);
  useEffect(() => setAnchor({ server: initial, wall: performance.now() }), [initial]);
  const now = anchor?.server === initial ? initial + Math.max(0, snapshot.wall - anchor.wall) : initial;
  const clock = auctionClock(end, now, waitingUntil, auctionState === "WAITING_UPDATE");
  const state = clock?.state;
  const target = clock?.target;
  const displayedDate = clock?.cutoff ?? end;
  const date = useMemo(() => !compact && Number.isFinite(displayedDate) ? displayDate(displayedDate) : "", [compact, displayedDate]);

  useEffect(() => {
    if (!state || target === undefined) return;
    const prior = previous.current;
    previous.current = { initial, state, target, reveal: snapshot.reveal };
    if (prior && (snapshot.reveal !== prior.reveal ||
      (prior.initial === initial && (prior.target !== target || prior.state !== state)))) {
      refreshOnce(() => router.refresh());
    }
  }, [initial, router, snapshot.reveal, state, target]);

  useEffect(() => {
    if (compact || !Number.isFinite(initial)) return;
    const refresh = setInterval(() => refreshOnce(() => router.refresh()), 60_000);
    return () => clearInterval(refresh);
  }, [compact, initial, router]);

  if (!clock) return null;
  const t = labels[locale];
  const waiting = clock.state === "waiting" || clock.state === "waiting-over";
  const ended = clock.state === "ended" || clock.state === "waiting-over";
  const seconds = Math.max(0, Math.ceil((clock.target - now) / 1000));
  const days = waiting ? 0 : Math.floor(seconds / 86400);
  const remaining = ended ? (waiting ? t.waitingOver : t.ended)
    : (days || (compact && !waiting) ? days + " " + t.day + " " : "") + timedParts(seconds - days * 86400);
  const kind = waiting ? "waiting" : "active";
  if (compact) {
    if (waiting) return <WaitingBadge locale={locale} remaining={remaining} ended={ended} cutoff={displayedDate}/>;
    return <div className="auction-countdown auction-countdown-compact" data-kind={kind}>
      {ended ? <strong>{remaining}</strong>
        : <strong role="timer" aria-live="off" aria-label={t.left + " " + remaining}>
          <span className="auction-days">{days} {t.day}</span>{" "}<span className="auction-hms">{timedParts(seconds % 86400)}</span>
        </strong>}
    </div>;
  }
  const title = <><ClockIcon/>{waiting ? t.waiting : t.left}</>;
  const content = <>
    <div className="auction-clock-readout">
      {waiting && !ended && <span className="auction-clock-window">{t.window}</span>}
      <strong role={ended ? undefined : "timer"} aria-live="off">{remaining}</strong>
    </div>
    <time dateTime={new Date(displayedDate).toISOString()}
      aria-label={(waiting ? t.cutoff : t.ends) + " " + date + " · " + t.zone}>
      {waiting && <span className="auction-clock-cutoff">{t.cutoff}</span>}
      <span className="auction-clock-stamp">{date}</span>
      <span className="auction-clock-zone"><LocationPin/>{t.zone}</span>
    </time>
    {waiting && <p className="auction-clock-help">{t.help}</p>}
  </>;
  return <div className="auction-countdown" data-kind={kind}><dt className="auction-clock-title">{title}</dt><dd>{content}</dd></div>;
}
