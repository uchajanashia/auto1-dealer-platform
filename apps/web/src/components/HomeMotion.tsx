"use client";
import { useEffect } from "react";

export function HomeMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".home-experience");
    if (!root) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let cleanup = () => {};
    function configure() {
      cleanup();
      if (!root || preference.matches) return;
      const animations = new Set<Animation>();
      const reveals = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          reveals.unobserve(entry.target);
          // Content remains visible without JavaScript or when enhancement fails.
          const animation = entry.target.animate([
            { opacity: 0, transform: "translateY(28px)" }, { opacity: 1, transform: "translateY(0)" },
          ], { duration: 700, easing: "cubic-bezier(.2,.65,.25,1)" });
          animations.add(animation);
          animation.finished.then(() => animations.delete(animation)).catch(() => {});
        }
      }, { threshold: 0.08 });
      root.querySelectorAll("[data-home-reveal]").forEach(element => reveals.observe(element));
      const depths = Array.from(root.querySelectorAll<HTMLElement>("[data-home-depth]"));
      const visible = new Set<HTMLElement>();
      let frame = 0;
      const update = () => {
        frame = 0;
        for (const element of visible) {
          const top = element.parentElement!.getBoundingClientRect().top;
          const shift = Math.max(-36, Math.min(36, -top * 0.055));
          element.style.transform = `translate3d(0,${shift}px,0) scale(1.08)`;
        }
      };
      const schedule = () => { if (!frame && visible.size) frame = requestAnimationFrame(update); };
      const depthObserver = new IntersectionObserver(entries => {
        for (const entry of entries) {
          const element = entry.target.querySelector<HTMLElement>("[data-home-depth]");
          if (element) { if (entry.isIntersecting) visible.add(element); else visible.delete(element); }
        }
        schedule();
      });
      depths.forEach(element => depthObserver.observe(element.parentElement!));
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule);
      cleanup = () => {
        reveals.disconnect(); depthObserver.disconnect(); cancelAnimationFrame(frame);
        animations.forEach(animation => animation.cancel());
        window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule);
        depths.forEach(element => element.style.removeProperty("transform"));
      };
    }
    configure(); preference.addEventListener("change", configure);
    return () => { cleanup(); preference.removeEventListener("change", configure); };
  }, []);
  return null;
}
