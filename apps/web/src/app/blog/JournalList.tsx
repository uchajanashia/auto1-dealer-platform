"use client";
import {useState} from "react";
import Link from "next/link";
import Image from "next/image";
import {localizedHref,type Locale} from "../../lib/locale";
import {labels,topics,type StoryCard,type Topic} from "../../lib/journal/labels";

export function StoryLinks({cards,locale}:{cards:StoryCard[];locale:Locale}){
  return <div className="journal-grid">{cards.map(card=><article key={card.slug}>
    <Link href={localizedHref("/blog/"+card.slug,locale)} prefetch={false}>
      <div className="journal-thumb"><Image src={card.image} alt={card.alt} fill sizes="(max-width:640px) 94vw,(max-width:1000px) 46vw,410px"/></div>
      <div className="journal-meta">{card.category}{card.modified&&<time dateTime={card.modified}>{card.dateLabel}</time>}</div>
      <h3>{card.title}</h3><p>{card.description}</p>
    </Link>
  </article>)}</div>;
}

export function JournalList({cards,locale}:{cards:StoryCard[];locale:Locale}) {
  const t=labels[locale];
  const [topic,setTopic]=useState<Topic|"all">("all");
  const [query,setQuery]=useState("");
  const keys=(Object.keys(topics) as Topic[]).filter(k=>cards.some(c=>c.topic===k));
  const terms=query.toLocaleLowerCase().trim().split(/\s+/u);
  const results=cards.filter(c=>(topic==="all"||topic===c.topic)&&terms.every(term=>
    (c.category+" "+c.title+" "+c.description).toLocaleLowerCase().includes(term)));
  const filtering=topic!=="all"||!!query.trim();
  const listed=filtering?results:results.slice(1);
  return <section className="container journal-list">
    <div className="journal-tools">
      <h2>{t.back} <span aria-live="polite" aria-label={t.count}>{results.length}</span></h2>
      <label><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label={t.search} placeholder={t.search} maxLength={80}/>
      </label>
    </div>
    <div className="journal-topics" role="group" aria-label={t.section}>
      <button aria-pressed={topic==="all"} onClick={()=>setTopic("all")}>{t.all}</button>
      {keys.map(k=><button key={k} aria-pressed={topic===k} onClick={()=>setTopic(k)}>{topics[k][locale]}</button>)}
    </div>
    <StoryLinks cards={listed} locale={locale}/>
    {filtering&&!results.length&&<div className="journal-empty" role="status"><p>{t.empty}</p><button className="button" onClick={()=>{setTopic("all");setQuery("")}}>{t.reset}</button></div>}
  </section>;
}
