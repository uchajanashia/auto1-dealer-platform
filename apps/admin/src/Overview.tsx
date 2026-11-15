import { useCallback, useEffect, useState } from "react";
import { ApiError, get, ListingPage, User } from "./api";
import { dateLabel, stateLabel } from "./manheim";
import { ManheimMonitor } from "./useManheimStatus";

type Metric = { value: string; detail?: string };
type OverviewData = {
  vehicles: Metric | null;
  source: Metric | null;
  enquiries: Metric | null;
  visitors: Metric | null;
};
type SiteStatistics = { vehicles: number; visitorsToday: number; day: string; timezone: string; updatedAt: string };
type Page = { total: number };

const unavailable = "მონაცემი მიუწვდომელია";
const numberLabel = (value: number) => new Intl.NumberFormat("ka-GE").format(value);

export function Overview({ user, monitor, onExpired }: { user: User; monitor: ManheimMonitor; onExpired: () => void }) {
  const [data, setData] = useState<OverviewData>({ vehicles: null, source: null, enquiries: null, visitors: null });
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const canViewEnquiries = ["OWNER", "ADMIN", "MANAGER"].includes(user.role);

  const refresh = useCallback(() => setRefreshKey(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    let expired = false;
    setLoading(true);
    const load = async <T,>(path: string): Promise<T | null> => {
      try { return await get<T>(path, controller.signal); }
      catch (error) {
        if (!controller.signal.aborted && error instanceof ApiError && error.status === 401 && !expired) {
          expired = true;
          onExpired();
        }
        return null;
      }
    };
    void Promise.all([
      load<ListingPage>("/api/v1/admin/listings?page=0&size=1&status=PUBLISHED"),
      load<Page>("/api/v1/admin/source-listings?page=0&size=1&source=manheim&excluded=false"),
      canViewEnquiries ? load<Page>("/api/v1/admin/enquiries?page=0&size=1") : Promise.resolve(null),
      load<SiteStatistics>("/api/v1/site-statistics"),
    ]).then(([listings, source, enquiries, stats]) => {
      if (controller.signal.aborted) return;
      setData({
        vehicles: listings ? { value: numberLabel(listings.total), detail: "საიტზე გამოქვეყნებული" } : null,
        source: source ? { value: numberLabel(source.total), detail: "Manheim-ის შენახული ჩანაწერები · სრული წამოღება ცალკე უნდა հաստատდეს" } : null,
        enquiries: enquiries ? { value: numberLabel(enquiries.total), detail: "ყველა სტატუსით კლიენტის მოთხოვნა" } : null,
        visitors: stats ? { value: numberLabel(stats.visitorsToday), detail: `დღეს · უნიკალური ბრაუზერების მიახლოებითი დათვლა · ${stats.day}` } : null,
      });
      setUpdatedAt(new Date());
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refreshKey, canViewEnquiries, onExpired]);

  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const run = monitor.run;
  const connectionState = monitor.error ? "მდგომარეობა მიუწვდომელია"
    : monitor.status?.demoMode ? "სატესტო წყარო"
    : monitor.status?.connected ? "დაკავშირებულია"
    : monitor.status ? stateLabel(monitor.status.state)
    : monitor.loading ? "მოწმდება…" : "მდგომარეობა უცნობია";
  const runState = run ? stateLabel(run.state) : monitor.loading ? "მოწმდება…" : "წამოღება ჯერ არ დაფიქსირებულა";
  const connectionIssue = Boolean(monitor.error || (monitor.status && !monitor.status.connected));
  const partial = run && ["PARTIAL", "FAILED", "INTERRUPTED", "LIMIT_REACHED"].includes(run.state);

  return <section className="overview" aria-labelledby="overview-title">
    <div className="heading"><div><h1 id="overview-title">მიმოხილვა</h1></div><button className="secondary" onClick={refresh} disabled={loading}>{loading ? "ახლდება…" : "განახლება ↻"}</button></div>
    <div className="overview-metrics" aria-busy={loading}>
      <article className="overview-metric"><span>მანქანები საიტზე</span><strong>{data.vehicles?.value ?? unavailable}</strong><small>{data.vehicles?.detail ?? "გამოქვეყნებული განცხადებები"}</small></article>
      <article className="overview-metric"><span>Manheim-ის ჩანაწერები</span><strong>{data.source?.value ?? unavailable}</strong><small>{data.source?.detail ?? "შენახული ჩანაწერები; სრული მარაგი დადასტურებული არ არის"}</small></article>
      <article className="overview-metric"><span>კლიენტის მოთხოვნები</span><strong>{data.enquiries?.value ?? (canViewEnquiries ? unavailable : "წვდომა შეზღუდულია")}</strong><small>{data.enquiries?.detail ?? (canViewEnquiries ? "ყველა სტატუსი" : "მოთხოვნების მართვის უფლება არ გაქვთ")}</small></article>
      <article className="overview-metric"><span>ვიზიტორები</span><strong>{data.visitors?.value ?? unavailable}</strong><small>{data.visitors?.detail ?? "უნიკალური ვიზიტორები დღეს"}</small></article>
    </div>
    <section className="overview-source" aria-labelledby="overview-source-title">
      <div><span className="eyebrow">წყაროს სინქრონიზაცია</span><h2 id="overview-source-title">Manheim</h2><p>კავშირი: <strong>{connectionState}</strong>{connectionIssue&&<span className="overview-warning"> — განაახლეთ კავშირი „წყაროებში“</span>}<br/>ბოლო წამოღება: <strong>{runState}</strong>{partial && <span className="overview-warning"> — სრული მარაგი დადასტურებული არ არის</span>}</p></div>
      {run && <dl><div><dt>დაწყება</dt><dd>{dateLabel(run.startedAt)}</dd></div><div><dt>ნანახი</dt><dd>{numberLabel(run.seen)}</dd></div><div><dt>შენახული</dt><dd>{numberLabel(run.stored)}</dd></div></dl>}
    </section>
    <p className="overview-updated" aria-live="polite">{loading ? "მონაცემები იტვირთება…" : updatedAt ? `განახლდა ${updatedAt.toLocaleTimeString("ka-GE", { hour: "2-digit", minute: "2-digit" })}` : "მონაცემები ვერ ჩაიტვირთა"} · ავტომატური განახლება ყოველ წუთში</p>
  </section>;
}
