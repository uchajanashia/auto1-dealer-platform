"use client";
import {LocalizedContent} from "./LocalizedContent";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { HomeFilm,FilmMedia } from "./HomeFilm";
import "./home-journey.css";

type Step = { title: string; text: string; href: string; action: string };
const scenes = ["discover", "compare", "consult"] as const;

export function HomeJourney({ title, steps,media }: { title: string; steps: Step[];media?:FilmMedia[] }) {
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [enhanced, setEnhanced] = useState(false);
  useEffect(() => {
    const section = root.current;
    if (!section) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const stage = section.querySelector<HTMLElement>(".journey-stage")!;
    const shortScreen = matchMedia("(max-height: 599px)");
    let frame = 0;
    const update = () => {
      frame = 0;
      const pin = !reduce.matches && !shortScreen.matches;
      setEnhanced(pin);
      if (!pin) return;
      const bounds = section.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(section).getPropertyValue("--journey-top")) || 80;
      const distance = Math.max(1, section.offsetHeight - stage.offsetHeight);
      const progress = Math.max(0, Math.min(1, (top - bounds.top) / distance));
      // Give each scene an equal share of the sticky scroll distance.
      setActive(Math.min(steps.length - 1, Math.floor(progress * steps.length)));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    const resize = new ResizeObserver(schedule);
    resize.observe(stage);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reduce.addEventListener("change", schedule);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reduce.removeEventListener("change", schedule);
    };
  }, [steps.length]);

  return <LocalizedContent><section ref={root} className={`journey-cinema${enhanced ? " is-enhanced" : ""}`} aria-labelledby="journey-title">
    <div className="journey-stage">
      <header className="journey-intro container"><p className="home-kicker">02 / ტრანსპორტირება</p><h2 id="journey-title">{title}</h2></header>
      <ol className="journey-scenes">
        {steps.map((step, index) => <li key={index} className={`journey-panel${active === index ? " is-current" : ""}`} inert={enhanced && active !== index} aria-hidden={enhanced && active !== index ? true : undefined}>
          <div className="journey-media"><HomeFilm media={media?.[index]} scene={scenes[index]} label={step.title} active={!enhanced || active === index} /></div>
          <div className="journey-scrim" />
          <div className="container journey-copy"><span className="journey-number">0{index + 1}<span> / 03</span></span><h3>{step.title}</h3><p>{step.text}</p><Link href={step.href}>{step.action}<span aria-hidden="true">↗</span></Link></div>
        </li>)}
      </ol>
      <div className="journey-timeline container" aria-hidden="true"><div>{steps.map((_, i) => <i key={i} className={active >= i ? "is-passed" : ""} />)}</div></div>
    </div>
  </section></LocalizedContent>;
}
