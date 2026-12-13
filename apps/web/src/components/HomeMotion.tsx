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
      cleanup = () => {
        reveals.disconnect();
        animations.forEach(animation => animation.cancel());
      };
    }
    configure(); preference.addEventListener("change", configure);
    return () => { cleanup(); preference.removeEventListener("change", configure); };
  }, []);
  return null;
}
