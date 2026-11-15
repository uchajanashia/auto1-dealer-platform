"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { HomeFilm,FilmMedia } from "./HomeFilm";
import "./home-journey.css";

type Step = { title: string; text: string; href: string; action: string };
const scenes = ["discover", "compare", "consult"] as const;

export function HomeJourney({ title, description, steps,media }: { title: string; description: string; steps: Step[];media?:FilmMedia[] }) {
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [enhanced, setEnhanced] = useState(false);
  useEffect(() => {
    const section = root.current;
    if (!section) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const panels = Array.from(section.querySelectorAll<HTMLElement>(".journey-panel"));
    const update = () => {
      frame = 0;
      setEnhanced(!reduce.matches);
      if (reduce.matches) return;
      const bounds = section.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(section).getPropertyValue("--journey-top")) || 80;
      const distance = section.offsetHeight - (innerHeight - top);
      const progress = Math.max(0, Math.min(1, (top - bounds.top) / distance));
      // Hold each scene before dissolving into the next; reversing scroll reverses the transition.
      const position = progress * 2.6;
      setActive(Math.min(2, Math.floor(position + .5)));
      panels.forEach((panel, index) => {
        const delta = index - position;
        const opacity = Math.max(0, Math.min(1, 1 - (Math.abs(delta) - .22) / .62));
        panel.style.setProperty("--scene-opacity", String(index === 2 && position > 2 ? 1 : opacity));
        panel.style.setProperty("--text-shift", `${Math.max(-1, Math.min(1, delta)) * 64}px`);
        panel.style.setProperty("--scene-scale", String(1.035 + Math.min(1, Math.abs(delta)) * .045));
      });
      section.style.setProperty("--journey-progress", String(progress));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reduce.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reduce.removeEventListener("change", schedule);
    };
  }, []);

  return <section ref={root} className={`journey-cinema${enhanced ? " is-enhanced" : ""}`} aria-labelledby="journey-title">
    <header className="journey-intro container"><p className="home-kicker">02 / არჩევანი მარტივად</p><h2 id="journey-title">{title}</h2><p>{description}</p></header>
    <div className="journey-stage">
      <ol className="journey-scenes">
        {steps.map((step, index) => <li key={index} className={`journey-panel${active === index ? " is-current" : ""}`} inert={enhanced && active !== index} aria-hidden={enhanced && active !== index ? true : undefined}>
          <div className="journey-media"><HomeFilm media={media?.[index]} scene={scenes[index]} label={step.title} active={!enhanced || active === index} /></div>
          <div className="journey-scrim" />
          <div className="container journey-copy"><span className="journey-number">0{index + 1}<span> / 03</span></span><h3>{step.title}</h3><p>{step.text}</p><Link href={step.href}>{step.action}<span aria-hidden="true">↗</span></Link></div>
        </li>)}
      </ol>
      <div className="journey-timeline container" aria-hidden="true"><span>შენი ავტომობილისკენ</span><div>{steps.map((_, i) => <i key={i} className={active >= i ? "is-passed" : ""} />)}</div><span>0{active + 1} / 03</span></div>
    </div>
  </section>;
}
