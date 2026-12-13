import {LocalizedContent} from "../components/LocalizedContent";
import {jsonLd,organizationStructuredData} from "../lib/seo";
import {localizedMetadata} from "../lib/localizedMetadata";
import {getLocale} from "../lib/requestLocale";
import {translate} from "../lib/translations";
import Link from "next/link";
import { Suspense } from "react";
import {RecentMatches} from "../components/Saved";
import {Ranking} from "../components/Discovery";
import { CatalogSection } from "../components/catalog";
import { HeroSearch } from "../components/HeroSearch";
import { HomeSearch } from "../components/HomeSearch";
import { HomeFilm } from "../components/HomeFilm";
import { HomeJourney } from "../components/HomeJourney";
import { HomeMotion } from "../components/HomeMotion";
import { HomeHeaderState } from "../components/HomeHeaderState";
import {requestCatalogOptions} from "../lib/requestCatalog";
import {getSiteContent,getCompanyContent,shown,filmMedia} from "../lib/siteContent";
import { WhyAuto1,PopularMakes } from "../components/CompanyContent";

import "./home.css";
import "./home-hero-polish.css";
import "./home-lower.css";
import {SiteStatistics} from "../components/SiteActivity";
import {editorialOrder} from "../lib/journal/editorial";
import {getJournal} from "../lib/journal/read";
import {labels} from "../lib/journal/labels";
import {defaultSiteValues} from "../lib/siteContent";
const homeHeadline={ka:"დაუზიანებელი მანქანები ამერიკიდან",en:"Undamaged cars from the USA",ru:"Автомобили из США без повреждений"};
export async function generateMetadata() {
  const title = homeHeadline[await getLocale()];
  return localizedMetadata({
    title: { absolute: title + " | AUTO1" },
    description: "შეარჩიე ავტომობილი ამერიკიდან და მიიღე კონსულტაცია საქართველოში მის ჩამოყვანაზე. დაათვალიერე AUTO1-ის კატალოგი და შეადარე მანქანების მონაცემები.",
    alternates: { canonical: "/" },
  });
}
export const dynamic="force-dynamic";
async function QuickSearch(){return <LocalizedContent>{<HomeSearch options={await requestCatalogOptions(false)}/>}</LocalizedContent>;}
export default async function Home(){
  const [{values:copy},{company}]=await Promise.all([getSiteContent(),getCompanyContent()]);
  const locale=await getLocale();
  const journal=shown(copy,"home.journal.enabled")?await getJournal():[];
  const latest=journal.find(a=>a.automated);
  const blogArticles=(locale==="ru"?journal:[...(latest?[latest]:[]),...editorialOrder(journal.filter(a=>a!==latest))]).slice(0,3);
  const headline=copy["home.title"]===translate(defaultSiteValues["home.title"],locale)?homeHeadline[locale]:copy["home.title"];
  const deliverySteps=[
    {href:"/services",action:"ყველა მომსახურება"},
    {href:"/contact",action:"გაიგე გადაზიდვის ფასი"},
    {href:"/search",action:"კატალოგის ნახვა"},
  ].map((link,index)=>({...link,title:copy[`home.delivery.${index+1}.title`],text:copy[`home.delivery.${index+1}.text`]}));
  return <LocalizedContent>{<div className="home-experience">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(organizationStructuredData(company,translate(copy.positioning,await getLocale())))}}/>
    <HomeMotion /><HomeHeaderState />
    {!shown(copy,"home.hero.enabled")&&<h1 className="sr-only">{headline}</h1>}
    {shown(copy,"home.hero.enabled")&&<section className="home-cinema" aria-labelledby="home-title">
      <HomeFilm media={filmMedia(copy,"performance")} scene="performance" label="ავტომობილების კოლექცია" priority />
      <div className="container home-cinema-content">
        <h1 id="home-title" className={shown(copy,"home.hero.title.enabled")?"home-enter":"sr-only"} style={{whiteSpace:"pre-line"}}>{headline}</h1>
        <div className="home-cinema-action home-enter">
          {shown(copy,"home.hero.description.enabled")&&<p className="home-cinema-copy">{copy.positioning}</p>}
          {shown(copy,"home.hero.button.enabled")&&<HeroSearch/>}
        </div>
      </div>
      {shown(copy,"home.search.enabled")&&<a className="home-scroll-cue" href="#find-your-car" aria-label="ავტომობილის ძიება"><span aria-hidden="true">↓</span></a>}
    </section>}
    {shown(copy,"home.search.enabled")&&<div id="find-your-car" className="home-find" data-home-reveal>
    <Suspense fallback={<section className="quick-search container" aria-label="სწრაფი ძიება" aria-busy="true"><div className="home-search-loading" role="status">ძიების ფილტრები იტვირთება…</div></section>}><QuickSearch/></Suspense>
    </div>}
    {shown(copy,"home.catalog.enabled")&&<RecentMatches/>}
    {shown(copy,"home.catalog.enabled")&&<div className="home-selection" data-home-reveal><p className="container home-kicker">01 / ავტომობილები</p>
    <Suspense fallback={<section className="container catalog home-catalog" aria-busy="true"><div className="home-catalog-loading" role="status">ავტომობილები იტვირთება…</div></section>}><CatalogSection/></Suspense>
    </div>}
    {shown(copy,"home.catalog.enabled")&&<Suspense fallback={null}><Ranking home/></Suspense>}
    {shown(copy,"home.why.enabled")&&<WhyAuto1/>}{shown(copy,"home.statistics.enabled")&&<SiteStatistics/>}{shown(copy,"home.makes.enabled")&&<PopularMakes/>}
    {shown(copy,"home.journey.enabled")&&<HomeJourney media={["discover","compare","consult"].map(scene=>filmMedia(copy,scene))} title={copy["home.delivery.title"]} steps={deliverySteps} />}
    {shown(copy,"home.services.enabled")&&<section className="home-care" aria-labelledby="home-care-title"><div className="container">
      <header className="home-care-intro" data-home-reveal>
        <p className="home-kicker">03 / ყველაფერი ერთ სივრცეში</p>
        <h2 id="home-care-title">{copy["home.benefits.title"]}</h2>
        <p className="home-care-copy">{copy["home.benefits.intro"]}</p>
        <Link className="home-tail-link" href="/services">ყველა მომსახურება <span aria-hidden="true">↗</span></Link>
      </header>
      <ol className="home-care-list" data-home-reveal>{[1,2,3,4,5].map(key=>
        <li key={key}><span className="home-care-number" aria-hidden="true">0{key}</span><p>{copy[`home.benefits.${key}`]}</p></li>
      )}</ol>
    </div></section>}
    {blogArticles.length>0&&<section className="home-journal" aria-labelledby="home-journal-title"><div className="container"><header><div><p className="home-kicker">04 / AUTO1 {labels[locale].heading}</p><h2 id="home-journal-title">{copy["home.journal.title"]}</h2></div><Link href="/blog" className="home-journal-all">{labels[locale].back} <span aria-hidden="true">↗</span></Link></header><div className="home-journal-list">{blogArticles.map((article,index)=><Link href={`/blog/${article.slug}`} key={article.slug}><span className="home-journal-number">0{index+1}</span><div><p>{article.category}</p><h3>{article.title}</h3></div><span className="home-journal-arrow" aria-hidden="true">↗</span></Link>)}</div></div></section>}
    {shown(copy,"home.finale.enabled")&&<section className="home-finale"><div className="container" data-home-reveal>
      <p className="home-kicker">05 / ერთად შევარჩიოთ</p>
      <div className="home-finale-row"><h2>{copy.looking_for_car}</h2><Link href="/contact" className="home-contact-link">დაგვიკავშირდი <span aria-hidden="true">↗</span></Link></div>
      <div className="home-finale-bottom"><p>{copy.looking_for_car_descr}</p><a href={company.phoneHref}>{company.phone} <span aria-hidden="true">↗</span></a></div>
    </div></section>}
  </div>}</LocalizedContent>;
}
