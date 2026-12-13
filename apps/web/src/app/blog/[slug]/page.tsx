import Link from "next/link";
import Image from "next/image";
import {notFound} from "next/navigation";
import {getJournal} from "../../../lib/journal/read";
import {destination,relatedStories,summary} from "../../../lib/journal/stories";
import {formatDate,labels} from "../../../lib/journal/labels";
import {localizedMetadata} from "../../../lib/localizedMetadata";
import {siteUrl,jsonLd} from "../../../lib/seo";
import {getLocale} from "../../../lib/requestLocale";
import {localizedHref} from "../../../lib/locale";
import {importGuide} from "../../../lib/pageCopy";

import {Suspense} from "react";
import {StoryMarket} from "../../../components/StoryMarket";
import {StoryLinks} from "../JournalList";
import "../blog.css";

type Props={params:Promise<{slug:string}>};
async function loadStory({params}:Props) {
  const [{slug},stories,locale]=await Promise.all([params,getJournal(),getLocale()]);
  const article=stories.find(a=>a.slug===slug);
  if(!article)notFound();
  return {article,stories,locale,path:"/blog/"+article.slug};
}
export async function generateMetadata(props:Props){
  const {article:a,path}=await loadStory(props);
  return localizedMetadata({title:a.title,description:a.description,alternates:{canonical:path},
    openGraph:{type:"article",section:a.category,modifiedTime:a.modified,publishedTime:a.published,
      images:[{url:siteUrl+a.image,width:1600,height:900,alt:a.alt}]}});
}

export default async function BlogArticlePage(props:Props){
  const {article:a,stories,locale,path}=await loadStory(props);
  const href=(path:string)=>localizedHref(path,locale);
  const t=labels[locale],url=siteUrl+href(path);
  const action=a.slug==="on-site-car-inspection-usa"
    ? {path:"/services#inspection",label:locale==="ka"?"ნახე, როგორ ვამოწმებთ ავტომობილს":"See how we check the vehicle"}
    : a.slug==="poti-car-collection"
      ? {path:"/services#delivery",label:locale==="ka"?"გაეცანი ტრანსპორტირების ეტაპებს":"See the delivery stages"}
      : destination(a.topic,locale);
  const links=relatedStories(a,stories);
  const author={"@type":"Organization","@id":siteUrl+"/#organization",name:"AUTO1",url:siteUrl+"/"};
  const structured={"@context":"https://schema.org","@graph":[
    {"@type":"BlogPosting",headline:a.title,description:a.description,articleSection:a.category,
      image:siteUrl+a.image,mainEntityOfPage:url,inLanguage:locale,publisher:author,author,
      dateModified:a.modified,datePublished:a.published,citation:a.source?.[1]},
    {"@type":"BreadcrumbList",itemListElement:[[t.home,href("/")],[t.heading,href("/blog")],[a.title,href(path)]]
      .map(([name,p],i)=>({"@type":"ListItem",position:i+1,name,item:siteUrl+p}))}
  ]};
  return <div className="container journal">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(structured)}}/>
    <article>
      <nav className="journal-breadcrumb" aria-label={t.navigation}>
        <Link href={href("/")}>{t.home}</Link> / <Link href={href("/blog")}>{t.heading}</Link> / <span aria-current="page">{a.title}</span>
      </nav>
      <header className="story-heading">
        <div className="journal-meta">{a.category}</div>
        <h1>{a.title}</h1><p>{a.intro}</p>
        <div className="story-byline">{a.automated?{ka:"AUTO1 · AI-ს მიერ მომზადებული სტატია",en:"AUTO1 · AI-generated article",ru:"AUTO1"}[locale]:a.modified?{ka:"AUTO1 · მომზადებულია AI-ის დახმარებით",en:"AUTO1 · Written with AI assistance",ru:"AUTO1"}[locale]:t.by}
          {a.modified&&<time dateTime={a.modified}>{!a.published&&t.updated+" "}{formatDate(a.modified,locale)}</time>}</div>
      </header>
      <figure className="story-photo">
        <Image src={a.image} alt={a.alt} width={1600} height={900} sizes="(max-width:1150px) 100vw,1100px" preload/>
        <figcaption>{t.image} · <a href={a.photoUrl} rel="noreferrer">{a.credit} / Unsplash</a></figcaption>
      </figure>
      <div className="story-body">
        {a.sections.map((s,i)=><section key={i}><h2>{s.title}</h2>
          {s.paragraphs.map((p,j)=><p key={j}>{p}</p>)}
          {s.items&&<ul>{s.items.map(item=><li key={item}>{item}</li>)}</ul>}
          {i===0&&<Link className="story-action" href={href(action.path)}>{action.label} ↗</Link>}
        </section>)}

        {a.source&&<p className="story-source">{t.source} · <a href={a.source[1]} rel="noreferrer">{a.source[0]} ↗</a></p>}
        <div className="story-end"><Link href={href("/blog")}>← {t.back}</Link><Link href={href("/services")}>{importGuide[locale][4]} ↗</Link></div>
      </div>
    </article>
    <Suspense fallback={null}><StoryMarket article={a}/></Suspense>
    {links.length>0&&<section className="story-related"><h2>{t.more}</h2><StoryLinks cards={links.map(a=>summary(a,locale))} locale={locale}/></section>}
  </div>;
}
