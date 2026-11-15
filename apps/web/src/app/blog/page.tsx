import type {Metadata} from "next";
import Link from "next/link";
import {getSiteContent} from "../../lib/siteContent";
import {blogArticlesFromValues} from "../../lib/blog";
import "./blog.css";

export const metadata:Metadata={title:"AUTO1-ის გზამკვლევი",description:"მანქანის არჩევის, ფოტოებისა და მონაცემების გადამოწმების პრაქტიკული გზამკვლევები.",alternates:{canonical:"/blog"}};

export default async function BlogPage(){const {values:c}=await getSiteContent(),blogArticles=blogArticlesFromValues(c);
  return <section className="container journal">
    <header className="journal-intro"><p className="eyebrow">AUTO1 / ცოდნა და არჩევანი</p><h1 style={{whiteSpace:"pre-line"}}>{c["blog.title"]}</h1><p>{c["blog.intro"]}</p></header>
    <div className="journal-grid">{blogArticles.map((article,index)=><article className={`journal-card journal-card-${index+1}`} key={article.slug}>
      <Link href={`/blog/${article.slug}`} className="journal-card-link"><div className="journal-art" aria-hidden="true"><span>0{index+1}</span><i>{index===0?"AUTO1":index===1?"SEARCH":"VIN"}</i></div><div className="journal-card-copy"><p className="eyebrow">{article.category}</p><h2>{article.title}</h2><p>{article.description}</p><span className="journal-read">წაიკითხე <span aria-hidden="true">↗</span></span></div></Link>
    </article>)}</div>
    <aside className="journal-cta"><p>უკვე იცი რას ეძებ?</p><Link className="button" href="/search">მოძებნე ავტომობილი <span aria-hidden="true">→</span></Link></aside>
  </section>;
}
