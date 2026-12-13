import {getLocale} from "../../lib/requestLocale";
import {pageMetadata} from "../../lib/pageCopy";
import {LocalizedContent} from "../../components/LocalizedContent";
import {localizedMetadata} from "../../lib/localizedMetadata";
import Link from 'next/link';
import {ServiceDescription,WhyAuto1,SellCar} from '../../components/CompanyContent';
import {getSiteContent,shown} from '../../lib/siteContent';
export async function generateMetadata(){return localizedMetadata({...pageMetadata("about",await getLocale()),alternates:{canonical:'/about'}});}
export default async function About(){const {values:c}=await getSiteContent();return <LocalizedContent>{<>
 <section className={'about-hero'+(c['about.image']?' has-cms-media':'')}>{c['about.image']&&<img className="cms-hero-media" src={c['about.image']} alt="" referrerPolicy="no-referrer"/>}<div className="container"><span className="eyebrow">AUTO1</span><h1 style={{whiteSpace:'pre-line'}}>{c['about.title']}</h1><p>{c['about.intro']}</p></div></section>
 {shown(c,'about.story.enabled')&&<section className="container about-content"><div><h2 style={{whiteSpace:'pre-line'}}>{c['about.story.title']}</h2><p>{c['about.story.body']}</p><p>{c['about.story.extra']}</p><Link className="button" href="/search">კატალოგის ნახვა →</Link></div><ol className="service-steps">{[1,2,3].map(i=><li key={i}><span>0{i}</span><div><h3>{c[`about.step${i}.title`]}</h3><p>{c[`about.step${i}.body`]}</p></div></li>)}</ol></section>}
 {shown(c,'about.services.enabled')&&<div className="container home-services"><ServiceDescription/></div>}{shown(c,'about.why.enabled')&&<WhyAuto1/>}{shown(c,'about.sell.enabled')&&<SellCar/>}
 {shown(c,'about.closing.enabled')&&<section className="container closing-cta"><h2>{c['about.closing.title']}</h2><Link className="button" href="/contact">კონსულტაცია →</Link></section>}
 </>}</LocalizedContent>;}
