import { useEffect, useRef, useState } from "react";
import { ApiError, get, mutate } from "./api";
import { ManheimStatus, sourceError } from "./manheim";

const path = "/api/v1/admin/sources/manheim";
const timedOut = "კავშირის აღდგენა ვერ დადასტურდა. შეამოწმეთ Manheim-ზე შესვლა და VPN, შემდეგ თავიდან სცადეთ. თუ პრობლემა მეორდება, მიმართეთ ტექნიკურ ადმინისტრატორს.";
const noApiRequest = "დაკავშირებისთვის საჭირო მოთხოვნა ვერ მივიღეთ. გახსნილ Manheim-ის გვერდზე ჩატვირთეთ მანქანების სია და ხელახლა სცადეთ. თუ სია უკვე ჩანს, დახმარებისთვის მიმართეთ ტექნიკურ ადმინისტრატორს.";
const authNotExposed = "Manheim-ის გვერდთან კავშირი ჩანს, მაგრამ ავტომატური წამოღებისთვის საჭირო წვდომა ვერ მივიღეთ. დამაკავშირებლის გასამართად მიმართეთ ტექნიკურ ადმინისტრატორს.";
const validationTimedOut = "დაკავშირების მონაცემები მიღებულია, მაგრამ სერვისმა Manheim-იდან მანქანების წამოღების უფლება ვერ დაადასტურა. განაახლეთ მდგომარეობა ან დახმარებისთვის მიმართეთ ტექნიკურ ადმინისტრატორს.";
const progressText = {
  PROVIDER_READY: "Manheim-ის გვერდი მზადაა. დაკავშირებისთვის საჭირო დადასტურებას ველოდებით…",
  HEADER_WAITING: "Manheim-ის გვერდი ჩაიტვირთა. თუ საჭიროა, დაასრულეთ შესვლა — სერვისთან კავშირი ჯერ არ დადასტურებულა…",
  API_REQUEST_SEEN: "Manheim-ის გვერდთან კავშირი ჩანს. სერვისთან დასაკავშირებლად საჭირო დადასტურებას ველოდებით…",
  CREDENTIAL_OBSERVED: "დაკავშირების მონაცემები მიღებულია. სერვისთან კავშირის შემოწმება იწყება…",
  VALIDATING: "სერვისი ამოწმებს, შეუძლია თუ არა Manheim-იდან მანქანების წამოღება…",
};
type Stage = keyof typeof progressText;
const stageOrder: Record<Stage, number> = { PROVIDER_READY: 0, HEADER_WAITING: 1, API_REQUEST_SEEN: 2, CREDENTIAL_OBSERVED: 3, VALIDATING: 4 };
type Attempt = { requestId: string; previousVersion: number; timer: ReturnType<typeof setTimeout>; stage?: Stage; providerReady: boolean; apiRequestSeen: boolean; bearerSeen: boolean };
const timeoutMessage = (pending: Attempt) => pending.bearerSeen || pending.stage === "VALIDATING" ? validationTimedOut : pending.apiRequestSeen || pending.providerReady ? authNotExposed : noApiRequest;
type Options = { enabled: boolean; status: ManheimStatus | null; onConnected: (status: ManheimStatus) => void; onExpired: () => void; onBusy: (busy: boolean) => void };

/** The page exchanges only a short-lived challenge. Credentials stay out of page messages and state. */
export function useManheimReconnect(options: Options) {
  const current = useRef(options); current.current = options;
  const attempt = useRef<Attempt | null>(null), alive = useRef(false), creating = useRef(false), generation = useRef(0);
  const [helper, setHelper] = useState<"CHECKING" | "READY" | "MISSING">("CHECKING");
  const [waiting, setWaiting] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");

  function clearAttempt(cancel: boolean) {
    const pending = attempt.current;
    attempt.current = null;
    if (pending) {
      clearTimeout(pending.timer);
      if (cancel) window.postMessage({ type: "AUTO1_MANHEIM_RECONNECT_CANCEL", requestId: pending.requestId }, window.location.origin);
    }
    if (alive.current) { setWaiting(false); current.current.onBusy(false); }
  }

  useEffect(() => {
    alive.current = true;
    if (!options.enabled) { setHelper("MISSING"); setWaiting(false); return () => { generation.current++; clearAttempt(true); alive.current = false; }; }
    setHelper("CHECKING");
    const ping = () => window.postMessage({ type: "AUTO1_MANHEIM_BRIDGE_PING" }, window.location.origin);
    const retry = setInterval(ping, 400);
    const discovery = setTimeout(() => { clearInterval(retry); setHelper(value => value === "READY" ? value : "MISSING"); }, 1800);
    async function receive(event: MessageEvent) {
      if (event.source !== window || event.origin !== window.location.origin || !current.current.enabled) return;
      const message = event.data;
      if (!message || typeof message !== "object" || message.type !== "AUTO1_MANHEIM_BRIDGE_STATUS") return;
      if (message.state === "READY") { clearInterval(retry); setHelper("READY"); return; }
      const pending = attempt.current;
      if (!pending || message.requestId !== pending.requestId) return;
      if (message.state === "WAITING") { if (!pending.stage) setNotice("გახსნილ Manheim-ის გვერდზე გაიარეთ ავტორიზაცია და საჭიროების შემთხვევაში შეიყვანეთ SMS-ის კოდი. კავშირის დადასტურებას ველოდებით…"); return; }
      if (message.state === "PROGRESS") {
        if (typeof message.stage !== "string" || !Object.hasOwn(progressText, message.stage)) return;
        const stage = message.stage as Stage;
        pending.providerReady ||= message.providerReady === true || stage === "PROVIDER_READY" || stage === "HEADER_WAITING";
        pending.apiRequestSeen ||= message.apiRequestSeen === true || stage === "API_REQUEST_SEEN";
        pending.bearerSeen ||= message.bearerSeen === true || stage === "CREDENTIAL_OBSERVED" || stage === "VALIDATING";
        if (pending.stage && stageOrder[stage] < stageOrder[pending.stage]) return;
        pending.stage = stage;
        setNotice(progressText[stage]);
        return;
      }
      if (message.state === "ERROR") {
        clearAttempt(true); setNotice("");
        if (message.code === "SESSION_EXPIRED") current.current.onExpired();
        else if (message.code === "BRIDGE_NO_API_REQUEST") setError(timeoutMessage(pending));
        else if (message.code === "BRIDGE_AUTH_NOT_EXPOSED") setError(authNotExposed);
        else if (message.code === "BRIDGE_TIMEOUT") setError(timeoutMessage(pending));
        else if (message.code === "AUTH_REQUIRED" || message.code === "INVALID_TOKEN") setError("Manheim-მა სერვისისთვის წვდომა არ დაადასტურა. გვერდზე შესვლა შეიძლება მოქმედი იყოს; საჭიროა მანქანების წამოღების კავშირის ტექნიკური შემოწმება.");
        else setError(typeof message.code === "string" && ["AUTH_REQUIRED", "PERMISSION_DENIED", "INVALID_TOKEN", "BROWSER_RECONNECT_INVALID", "BROWSER_RECONNECT_UNAVAILABLE", "CONNECTOR_UNAVAILABLE"].includes(message.code)
          ? sourceError(new ApiError(503, message.code)) : timedOut);
        return;
      }
      if (message.state !== "CONNECTED") return;
      try {
        const verified = await get<ManheimStatus>(path);
        if (!alive.current || attempt.current !== pending) return;
        // An extension message alone cannot establish success, including when an old connection exists.
        if (verified.demoMode || !verified.connected || (verified.credentialVersion ?? 0) <= pending.previousVersion) {
          clearAttempt(true); setNotice(""); setError("Manheim-თან ახალი კავშირი სერვისმა ვერ დაადასტურა. სცადეთ ხელახლა."); return;
        }
        clearAttempt(false); current.current.onConnected(verified);
        setError(""); setNotice("Manheim-თან კავშირი აღდგენილია და სერვისმა გადაამოწმა. შეგიძლიათ წამოიღოთ მანქანები.");
      } catch (failure) {
        if (!alive.current || attempt.current !== pending) return;
        clearAttempt(true); setNotice("");
        if (failure instanceof ApiError && failure.status === 401) current.current.onExpired();
        else setError(sourceError(failure));
      }
    }
    window.addEventListener("message", receive);
    ping();
    return () => { generation.current++; clearTimeout(discovery); clearInterval(retry); window.removeEventListener("message", receive); clearAttempt(true); alive.current = false; };
  }, [options.enabled]);

  async function reconnect() {
    if (!current.current.enabled || current.current.status?.demoMode || helper !== "READY" || attempt.current || creating.current) return;
    creating.current = true; setError(""); setNotice(""); setWaiting(true); current.current.onBusy(true);
    const startedGeneration = generation.current;
    const previousVersion = current.current.status?.credentialVersion ?? 0;
    try {
      const challenge = await mutate<{ ticket: string; expiresAt: string }>(path + "/browser-reconnect", "POST", {});
      if (!alive.current || !current.current.enabled || generation.current !== startedGeneration) return;
      const remaining = Math.min(120000, Date.parse(challenge.expiresAt) - Date.now());
      if (typeof challenge.ticket !== "string" || !challenge.ticket || !Number.isFinite(remaining) || remaining <= 0) throw new ApiError(400, "BROWSER_RECONNECT_INVALID");
      const requestId = crypto.randomUUID();
      // A short display-only grace lets the bridge's expiry reason arrive. Capture and server expiry remain unchanged.
      const timer = setTimeout(() => {
        const pending = attempt.current;
        if (!pending || pending.requestId !== requestId) return;
        clearAttempt(true); setNotice(""); setError(timeoutMessage(pending));
      }, remaining + 1000);
      attempt.current = { requestId, previousVersion, timer, providerReady: false, apiRequestSeen: false, bearerSeen: false };
      setNotice("იხსნება Manheim. ამ გვერდს ნუ დახურავთ, სანამ კავშირი დადასტურდება.");
      window.postMessage({ type: "AUTO1_MANHEIM_RECONNECT", requestId, ticket: challenge.ticket, expiresAt: challenge.expiresAt }, window.location.origin);
    } catch (failure) {
      if (!alive.current || generation.current !== startedGeneration) return;
      clearAttempt(true);
      if (failure instanceof ApiError && failure.status === 401) current.current.onExpired();
      else setError(sourceError(failure));
    } finally { creating.current = false; }
  }

  return { helper, waiting, error, notice, reconnect };
}
