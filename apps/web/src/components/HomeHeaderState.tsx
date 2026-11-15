"use client";

import { useEffect } from "react";

/** Keep the shared navigation legible as the homepage's video leaves the viewport. */
export function HomeHeaderState() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("body > .header");
    const hero = document.querySelector<HTMLElement>(".home-cinema");
    if (!header || !hero) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const headerBottom = header.getBoundingClientRect().bottom;
      header.dataset.homeSurface = hero.getBoundingClientRect().bottom <= headerBottom + 80 ? "solid" : "video";
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const sizeObserver = new ResizeObserver(schedule);
    sizeObserver.observe(hero);
    sizeObserver.observe(header);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      delete header.dataset.homeSurface;
    };
  }, []);
  return null;
}
