import Link from "next/link";
import { Suspense } from "react";
import { CatalogSection } from "../components/catalog";
import { HomeSearch } from "../components/HomeSearch";
import { HomeFilm } from "../components/HomeFilm";
import { HomeJourney } from "../components/HomeJourney";
import { HomeMotion } from "../components/HomeMotion";
import { HomeHeaderState } from "../components/HomeHeaderState";
import { getCatalogOptions } from "../lib/catalog";
import {getSiteContent,getCompanyContent,buyingStepsFromValues,shown,filmMedia} from "../lib/siteContent";
import { WhyAuto1,PopularMakes } from "../components/CompanyContent";

import "./home.css";
import "./home-hero-polish.css";
import "./home-lower.css";
import {SiteStatistics} from "../components/SiteActivity";
import {blogArticlesFromValues} from "../lib/blog";
export const metadata={alternates:{canonical:"/"}};
export const dynamic="force-dynamic";
async function QuickSearch(){return <HomeSearch options={await getCatalogOptions()}/>;}
export default async function Home(){
  const [{values:copy},{company}]=await Promise.all([getSiteContent(),getCompanyContent()]);
  const blogArticles=blogArticlesFromValues(copy);
  const buyingSteps=buyingStepsFromValues(copy);
  return <div className="home-experience"><HomeMotion /><HomeHeaderState />
    {!shown(copy,"home.hero.enabled")&&<h1 className="sr-only">{copy["home.title"]}</h1>}
    {shown(copy,"home.hero.enabled")&&<section className="home-cinema" aria-labelledby="home-title">
      <HomeFilm media={filmMedia(copy,"performance")} scene="performance" label="ავტომობილების კოლექცია" priority />
      <div className="container home-cinema-content">
        <h1 id="home-title" className={shown(copy,"home.hero.title.enabled")?"home-enter":"sr-only"} style={{whiteSpace:"pre-line"}}>{copy["home.title"]}</h1>
        <div className="home-cinema-action home-enter">
          {shown(copy,"home.hero.description.enabled")&&<p className="home-cinema-copy">{copy.positioning}</p>}
          {shown(copy,"home.hero.button.enabled")&&<Link className="home-explore" href="/search">{copy["home.hero.button"]} <span aria-hidden="true">↗</span></Link>}
        </div>
      </div>
      {shown(copy,"home.search.enabled")&&<a className="home-scroll-cue" href="#find-your-car" aria-label="ავტომობილის ძიება"><span aria-hidden="true">↓</span></a>}
    </section>}
    {shown(copy,"home.search.enabled")&&<div id="find-your-car" className="home-find" data-home-reveal>
    <Suspense fallback={<section className="quick-search container" aria-label="სწრაფი ძიება" aria-busy="true"><div className="home-search-loading" role="status">ძიების ფილტრები იტვირთება…</div></section>}><QuickSearch/></Suspense>
    </div>}
    {shown(copy,"home.catalog.enabled")&&<div className="home-selection" data-home-reveal><p className="container home-kicker">01 / ავტომობილები</p>
    <Suspense fallback={<section className="container catalog home-catalog" aria-busy="true"><div className="home-catalog-loading" role="status">ავტომობილები იტვირთება…</div></section>}><CatalogSection/></Suspense>
    </div>}
    {shown(copy,"home.why.enabled")&&<WhyAuto1/>}{shown(copy,"home.statistics.enabled")&&<SiteStatistics/>}{shown(copy,"home.makes.enabled")&&<PopularMakes/>}
    {shown(copy,"home.journey.enabled")&&<HomeJourney media={["discover","compare","consult"].map(scene=>filmMedia(copy,scene))} title={copy.buy_dream_car} description={copy.buy_dream_car_descr} steps={buyingSteps} />}
    {shown(copy,"home.services.enabled")&&<section className="home-care" aria-labelledby="home-care-title"><div className="container">
      <div className="home-care-intro" data-home-reveal><div><p className="home-kicker">03 / ყველაფერი ერთ სივრცეში</p><h2 id="home-care-title">{copy.detailed_text_hand_i1}</h2><Link className="home-tail-link" href="/services">ყველა მომსახურება <span aria-hidden="true">↗</span></Link></div><div className="home-care-copy"><p>{copy.detailed_text_hand_i2}</p><p>{copy.detailed_text_hand_i3}</p></div></div>
      <ol className="home-care-list" data-home-reveal>{[4,5,6,7,8].map((key,index)=><li key={key}><span className="home-care-number" aria-hidden="true">0{index+1}</span><p>{copy[`detailed_text_hand_i${key}`]}</p><span className="home-care-check" aria-hidden="true">↗</span></li>)}</ol>
    </div></section>}
    {shown(copy,"home.sell.enabled")&&<section className="home-sell" aria-labelledby="home-sell-title"><div className="container home-sell-inner">
      <div className="home-sell-photo"><img src="/assets/home/road-desktop.jpg" alt="ავტომობილი ღია გზაზე" width="1440" height="900" loading="lazy" decoding="async"/></div>
      <div className="home-sell-copy" data-home-reveal><p className="home-kicker">AUTO1 · ყიდვა და გაყიდვა</p><h2 id="home-sell-title">{copy.sell_car}</h2><p>{copy.sell_car_descr}</p><Link className="home-tail-link" href="/contact?topic=sell">გაყიდვაში დახმარება <span aria-hidden="true">↗</span></Link></div>
    </div></section>}
    {shown(copy,"home.journal.enabled")&&<section className="home-journal" aria-labelledby="home-journal-title"><div className="container"><header><div><p className="home-kicker">04 / AUTO1 გზამკვლევი</p><h2 id="home-journal-title">{copy["home.journal.title"]}</h2></div><Link href="/blog" className="home-journal-all">ყველა გზამკვლევი <span aria-hidden="true">↗</span></Link></header><div className="home-journal-list">{blogArticles.map((article,index)=><Link href={`/blog/${article.slug}`} key={article.slug}><span className="home-journal-number">0{index+1}</span><div><p>{article.category}</p><h3>{article.title}</h3></div><span className="home-journal-arrow" aria-hidden="true">↗</span></Link>)}</div></div></section>}
    {shown(copy,"home.finale.enabled")&&<section className="home-finale"><div className="container" data-home-reveal>
      <p className="home-kicker">05 / ერთად შევარჩიოთ</p>
      <div className="home-finale-row"><h2>{copy.looking_for_car}</h2><Link href="/contact" className="home-contact-link">დაგვიკავშირდი <span aria-hidden="true">↗</span></Link></div>
      <div className="home-finale-bottom"><p>{copy.looking_for_car_descr}</p><a href={company.phoneHref}>{company.phone} <span aria-hidden="true">↗</span></a></div>
    </div></section>}
  </div>;
}
