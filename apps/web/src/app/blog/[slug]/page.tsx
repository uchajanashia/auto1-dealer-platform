import type {Metadata} from "next";
import Link from "next/link";
import {notFound} from "next/navigation";
import {getSiteContent} from "../../../lib/siteContent";
import {blogArticlesFromValues} from "../../../lib/blog";
import "../blog.css";

type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const slug=(await params).slug;const article=blogArticlesFromValues((await getSiteContent()).values).find(a=>a.slug===slug);
  if(!article)return {title:"სტატია ვერ მოიძებნა",robots:{index:false,follow:false}};
  return {title:article.title,description:article.description,alternates:{canonical:`/blog/${article.slug}`},openGraph:{type:"article",title:article.title,description:article.description}};
}

export default async function BlogArticlePage({params}:Props){
  const slug=(await params).slug;const article=blogArticlesFromValues((await getSiteContent()).values).find(a=>a.slug===slug);if(!article)notFound();
  const url=`https://auto1.ge/blog/${article.slug}`;
  const structured={"@context":"https://schema.org","@type":"Article",headline:article.title,description:article.description,articleSection:article.category,mainEntityOfPage:url,publisher:{"@type":"Organization",name:"AUTO1",url:"https://auto1.ge"}};
  return <article className="container journal-article"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(structured).replace(/</g,"\\u003c")}}/>
    <nav className="journal-breadcrumb" aria-label="პურის ნამცეცები"><Link href="/">მთავარი</Link><span aria-hidden="true">/</span><Link href="/blog">გზამკვლევი</Link><span aria-hidden="true">/</span><span aria-current="page">{article.category}</span></nav>
    <header className="journal-article-heading"><p className="eyebrow">{article.category} · AUTO1</p><h1>{article.title}</h1><p className="journal-article-lead">{article.intro}</p></header>
    <div className="journal-article-body">{article.sections.map((section,index)=><section key={section.title}><span className="journal-section-number">0{index+1}</span><div><h2>{section.title}</h2>{section.paragraphs.map((paragraph,i)=><p key={i}>{paragraph}</p>)}{section.items&&<ul>{section.items.map(item=><li key={item}>{item}</li>)}</ul>}</div></section>)}
      <aside className="journal-article-cta"><h2>გინდა შეადარო ხელმისაწვდომი ავტომობილები?</h2><p>გამოიყენე ძიება და შეარჩიე შენთვის მნიშვნელოვანი პირობები.</p><Link className="button" href="/search">ავტომობილების ნახვა <span aria-hidden="true">↗</span></Link></aside>
    </div><footer className="journal-back"><Link href="/blog">← ყველა გზამკვლევი</Link><Link href="/search">ავტომობილები ↗</Link></footer>
  </article>;
}
