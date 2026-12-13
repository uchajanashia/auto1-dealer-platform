import Link from "next/link";
import Image from "next/image";
import {defaultSiteValues,getSiteContent} from "../../lib/siteContent";
import {translate} from "../../lib/translations";
import {getLocale} from "../../lib/requestLocale";
import {pageMetadata} from "../../lib/pageCopy";
import {localizedMetadata} from "../../lib/localizedMetadata";
import {localizedHref} from "../../lib/locale";
import {jsonLd,siteUrl} from "../../lib/seo";
import {editorialOrder} from "../../lib/journal/editorial";
import {getJournal} from "../../lib/journal/read";
import {summary} from "../../lib/journal/stories";
import {labels} from "../../lib/journal/labels";
import {JournalList} from "./JournalList";
import "./blog.css";

export async function generateMetadata(){
  const [locale,[cover]]=await Promise.all([getLocale(),getJournal()]);
  return localizedMetadata({...pageMetadata("blog",locale),alternates:{canonical:"/blog"},
    openGraph:{type:"website",images:cover?[{url:siteUrl+cover.image,alt:cover.alt}]:[]}});
}

export default async function BlogPage(){
  const [locale,sourceArticles,{values}]=await Promise.all([getLocale(),getJournal(),getSiteContent()]);
  const articles=locale==="ru"?sourceArticles:editorialOrder(sourceArticles);
  const custom=(key:string)=>values[key]!==translate(defaultSiteValues[key],locale)?values[key]:undefined;
  const t=labels[locale],cover=articles[0];
  const heading=custom("blog.title")||t.heading,intro=custom("blog.intro");
  const cards=articles.map(a=>summary(a,locale));
  const list={"@context":"https://schema.org","@type":"ItemList",name:heading,numberOfItems:cards.length,
    itemListElement:cards.map((a,i)=>({"@type":"ListItem",position:i+1,name:a.title,url:siteUrl+localizedHref("/blog/"+a.slug,locale)}))};
  return <div className="journal">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(list)}}/>
    {cover?<header className="journal-cover">
      <Image src={cover.image} fill sizes="100vw" preload alt={cover.alt}/>
      <div className="container">
        <h1>AUTO1 <span>{heading}</span></h1>
        <Link href={localizedHref("/blog/"+cover.slug,locale)}>
          <h2>{cover.title}</h2>
          <span className="journal-read">{t.read} <span aria-hidden="true">↗</span></span>
        </Link>
      </div>
    </header>:<h1 className="container">{heading}</h1>}
    {intro&&<div className="container"><p style={{marginTop:24}}>{intro}</p></div>}
    <JournalList cards={cards} locale={locale}/>
  </div>;
}
