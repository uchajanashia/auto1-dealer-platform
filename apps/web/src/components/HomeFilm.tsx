"use client";
import {LocalizedContent} from "./LocalizedContent";

import { useEffect, useId, useRef, useState } from "react";

type Connection = EventTarget & { saveData?: boolean; effectiveType?: string };
export type FilmMedia={imageDesktop?:string;imageMobile?:string;videoDesktop?:string;videoMobile?:string};
type Props = { scene: "performance" | "city" | "road" | "consult" | "discover" | "compare"; label: string; priority?: boolean; active?: boolean;media?:FilmMedia };

// Posters render before hydration. Offscreen and reduced-data visitors don't load a movie.
export function HomeFilm({ scene, label, priority = false, active = true,media }: Props) {
  const imageDesktop=media?(media.imageDesktop??""):`/assets/home/${scene}-desktop.jpg`,imageMobile=media?(media.imageMobile??imageDesktop):`/assets/home/${scene}-mobile.jpg`;
  const desktopVideo=media?media.videoDesktop??"":`/assets/home/${scene}-desktop.mp4`,mobileVideo=media?(media.videoMobile??desktopVideo):`/assets/home/${scene}-mobile.mp4`;
  const [isMobile,setIsMobile]=useState(false);
  const hasVideo=Boolean(isMobile?mobileVideo:desktopVideo);
  useEffect(()=>{const query=matchMedia("(max-width: 700px)");const update=()=>setIsMobile(query.matches);update();query.addEventListener("change",update);return()=>query.removeEventListener("change",update);},[]);
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const control = useRef<() => void>(() => {});
  const id = useId();
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const player = video.current, element = frame.current;
    if (!player || !element||!hasVideo) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    setReady(false);setPlaying(false);setLoading(false);
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    let visible = false, disposed = false, manual: boolean | null = null, otherPlaying = false, pending = false;
    const allowed = () => manual ?? (!reduce.matches && !connection?.saveData && !/^(slow-)?2g$/.test(connection?.effectiveType ?? ""));
    const wanted = () => active && visible && !document.hidden && allowed() && !otherPlaying && !disposed;
    const update = () => {
      if (!wanted()) { player.pause(); setLoading(false); return; }
      if (pending || !player.paused) return;
      const clip=isMobile?mobileVideo:desktopVideo;if(!clip){player.pause();setLoading(false);return;}
      if (!player.getAttribute("src")) player.src=clip;
      pending = true; setLoading(true);
      player.play().then(() => { if (!wanted()) player.pause(); }).catch(() => {
        if (!disposed) { manual = false; setPlaying(false); }
      }).finally(() => { pending = false; if (!disposed) setLoading(false); });
    };
    control.current = () => {
      manual = !(!player.paused || pending && wanted());
      otherPlaying = false; setFailed(false);
      if (player.error) { player.removeAttribute("src"); player.load(); }
      update();
    };
    const observer = new IntersectionObserver(entries => {
      const next = entries[0].isIntersecting;
      if (next && !visible) otherPlaying = false;
      visible = next; update();
    }, { threshold: 0.12 });
    const stopOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) { otherPlaying = true; update(); }
    };
    const preferencesChanged = () => { manual = null; update(); };
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("auto1-video-play", stopOther);
    reduce.addEventListener("change", preferencesChanged);
    connection?.addEventListener("change", preferencesChanged);
    return () => {
      disposed = true; observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("auto1-video-play", stopOther);
      reduce.removeEventListener("change", preferencesChanged);
      connection?.removeEventListener("change", preferencesChanged);
      player.pause(); player.removeAttribute("src"); player.load();
    };
  }, [scene, id, active,desktopVideo,mobileVideo,hasVideo,isMobile]);

  return <LocalizedContent><div className={`home-film${ready ? " is-ready" : ""}`} ref={frame}>
    <div className="home-film-image" aria-hidden="true">
      {(imageDesktop||imageMobile)&&<picture className={`${!imageDesktop?"no-desktop-image":""} ${!imageMobile?"no-mobile-image":""}`}><source media="(max-width: 700px)" srcSet={imageMobile} />
        <img referrerPolicy="no-referrer" src={imageDesktop||imageMobile} alt="" width="1920" height="1080" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} />
      </picture>}
      <video key={isMobile?"mobile":"desktop"} ref={video} muted loop playsInline preload="none" tabIndex={-1}
        onLoadedData={() => setReady(true)}
        onPlaying={() => { setPlaying(true); setLoading(false); window.dispatchEvent(new CustomEvent("auto1-video-play", { detail: id })); }}
        onPause={() => setPlaying(false)}
        onError={() => { setReady(false); setFailed(true); setLoading(false); setPlaying(false); }} />
    </div>
    <div className="home-film-shade" aria-hidden="true" />
    {hasVideo&&<div className="home-film-controls">
      <button type="button" onClick={() => control.current()} aria-label={playing || loading ? `${label}: ვიდეოს შეჩერება` : `${label}: ვიდეოს ჩართვა`}>
        <span aria-hidden="true">{playing || loading ? "Ⅱ" : "▶"}</span>
      </button>
      {failed && <span role="status" className="home-film-error">ვიდეო ვერ ჩაიტვირთა</span>}
    </div>}
  </div></LocalizedContent>;
}
