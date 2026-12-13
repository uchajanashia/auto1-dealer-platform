import Link from "next/link";
import {getLocale} from "../../lib/requestLocale";
import {localizedHref} from "../../lib/locale";
import {translate} from "../../lib/translations";
import {localizedMetadata} from "../../lib/localizedMetadata";
import {pageMetadata} from "../../lib/pageCopy";
import {jsonLd,siteUrl} from "../../lib/seo";
import {defaultSiteValues,getCompanyContent,getSiteContent,shown} from "../../lib/siteContent";
import {SellCar} from "../../components/CompanyContent";
import {EnquiryForm} from "../../components/EnquiryForm";
import {serviceCopy} from "./copy";
import "./services.css";

const cover="/assets/journal/us-car-import-cost.webp";
const iconPaths=[
  "M5 14h1m4-8h5l3 5H4l2-5h4M2 16v-3l2-2m-2 5h8m-6 0v3h2v-3m14 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-1 3 3 3",
  "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM2 10h20M6 15h4",
  "M4 17l-2-5 10-3 10 3-2 5M6 10V6h12v4M10 6V3h4v3m-2 3v7M2 20q2 2 5 0t5 0 5 0 5 0",
  "M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M18 4a4 4 0 0 1 0 7m1 3a5 5 0 0 1 3 5"
];
function Glyph({path}:{path:string}){
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}
function Arrow(){return <Glyph path="M4 12h16m-6-6 6 6-6 6"/>;}
function Rows({rows,firstOpen=false}:{rows:string[][];firstOpen?:boolean}){
  return <div className="svc-rows">{rows.map(([q,a],i)=>
    <details key={i} open={firstOpen&&i===0}>
      <summary>{q}<span aria-hidden="true"/></summary><p>{a}</p>
    </details>)}</div>;
}
export async function generateMetadata(){
  const locale=await getLocale();
  const t=serviceCopy[locale];
  const title=pageMetadata("services",locale).title;
  const image=siteUrl+cover;
  return localizedMetadata({title,description:t.meta,alternates:{canonical:"/services"},
    openGraph:{type:"website",images:[{url:image,width:1600,height:900,alt:t.imageAlt}]},
    twitter:{card:"summary_large_image",title,description:t.meta,images:[image]}});
}
export default async function Services(){
  const [locale,{values:c},{company,companyLinks}]=await Promise.all([getLocale(),getSiteContent(),getCompanyContent()]);
  const t=serviceCopy[locale];
  const href=(path:string)=>localizedHref(path,locale);
  const enabled=(key:string)=>shown(c,"services."+key+".enabled");
  const hasForm=shown(c,"contact.form.enabled");
  const consult=hasForm?"#consultation":href("/contact");
  const custom=(key:string,fallback="")=>c[key]!==translate(defaultSiteValues[key],locale)?c[key]:fallback;
  const title=custom("services.title",t.title);
  const intro=custom("services.intro",t.intro);
  const extraBenefits=[4,5,6,7,8].map(i=>custom("detailed_text_hand_i"+i)).filter(Boolean);
  const url=siteUrl+href("/services");
  const serviceNames=t.services.filter((_,i)=>(i>1||enabled("description"))&&(i!==4||enabled("steps")));
  const service={"@context":"https://schema.org","@type":"Service","@id":url+"#service",
    name:pageMetadata("services",locale).title,description:t.meta,url,image:siteUrl+cover,
    areaServed:{"@type":"Country",name:"Georgia",identifier:"GE"},
    provider:{"@type":"AutoDealer","@id":siteUrl+"/#organization",name:company.name,alternateName:"Auto1 Georgia",
      url:siteUrl+"/",telephone:company.phone,email:company.email,address:company.address,logo:siteUrl+"/assets/logo_AUTO1.png",
      sameAs:["https://www.facebook.com/auto1georgia","https://www.instagram.com/auto1.georgia/","https://www.tiktok.com/@auto1.group"]},
    hasOfferCatalog:{"@type":"OfferCatalog",name:t.section,itemListElement:serviceNames.map(name=>({"@type":"Offer",itemOffered:{"@type":"Service",name}}))}};
  const crumbs={"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:[
    {"@type":"ListItem",position:1,name:t.home,item:siteUrl+href("/")},
    {"@type":"ListItem",position:2,name:t.section,item:url}]};
  const nav=[enabled("description")&&"inspection","purchase",enabled("steps")&&"delivery",enabled("why")&&"our-team"];
  const teamImage=c["why.image1"];
  return <div className="svc">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(service)}}/>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(crumbs)}}/>
    <section className="svc-hero" aria-labelledby="svc-title">
      <img src={c["services.image"]||cover} width="1600" height="900" fetchPriority="high" referrerPolicy="no-referrer" alt=""/>
      <div className="container"><div className="svc-copy">
        <div className="svc-kicker"><span>AUTO1 GEORGIA</span><i/>{t.section}</div>
        <h1 id="svc-title">{title}</h1><p>{intro}</p>
        <div className="svc-actions"><a className="svc-primary" href={consult}>{t.cta}<Arrow/></a>
          <Link className="svc-secondary" href={href("/search")}>{t.catalog}<span aria-hidden="true">↗</span></Link>
        </div>
      </div></div>
    </section>
    <nav className="container svc-nav" aria-label={t.navLabel}>{nav.map((id,i)=>id&&
      <a key={id} href={"#"+id}><Glyph path={iconPaths[i]}/>{t.nav[i]}<span aria-hidden="true">↓</span></a>)}</nav>
    {enabled("description")&&<section id="inspection" className="container svc-section svc-split">
      <figure className="svc-photo"><img src="/assets/journal/condition-report.webp" alt={t.guideAlt} width="1600" height="900" loading="lazy"/></figure>
      <div><div className="svc-kicker">{t.inspection}</div>
        <h2>{custom("detailed_text_hand_i1",t.checkTitle)}</h2><p>{custom("detailed_text_hand_i2",t.checkText)}</p>
        {custom("detailed_text_hand_i3")&&<p>{c.detailed_text_hand_i3}</p>}
        {extraBenefits.length>0&&<ul>{extraBenefits.map((v,i)=><li key={i}>{v}</li>)}</ul>}
        <Rows rows={t.checks} firstOpen/>
        <Link className="svc-link" href={href("/blog/daunagebeli-avtomobilis-shercheva")}>{t.guide}<Arrow/></Link>
      </div>
    </section>}
    <section className="svc-purchase" id="purchase"><span id="import-cost" aria-hidden="true"/><div className="container svc-section svc-split">
      <div><div className="svc-kicker">{t.purchase}</div><h2>{t.purchaseTitle}</h2><p>{t.purchaseText}</p>
        <ul className="svc-checklist">{t.checklist.map(item=><li key={item}><Glyph path="M4 12l5 5L20 6"/>{item}</li>)}</ul>
        <a className="svc-link" href={consult}>{t.cta}<Arrow/></a>
      </div>
      <aside className="svc-finance" id="financing">
        <Glyph path="M3 6h18v13H3zM3 10h18M6 15h4"/>
        <h3>{t.finance}</h3><p>{t.financeText}</p>
        <a className="svc-primary" href={consult}>{t.formTitle}<Arrow/></a>
      </aside>
    </div></section>
    {enabled("steps")&&<section id="delivery" className="container svc-section svc-delivery">
      <div className="svc-kicker">{t.delivery}</div><h2>{custom("buy_dream_car",t.deliveryTitle)}</h2>
      {custom("buy_dream_car_descr")&&<p>{c.buy_dream_car_descr}</p>}
      <img src="/assets/journal/shipping-usa-georgia.webp" alt="" width="1600" height="900" loading="lazy"/>
      <ol>{t.route.map(([label,text],i)=><li key={i}><span aria-hidden="true">0{i+1}</span>
        <h3>{custom("buy_dream_car_i"+(i+1),label)}</h3><p>{custom("buy_dream_car_i"+(i+1)+"_descr",text)}</p></li>)}</ol>
      <Link className="svc-link" href={href(locale==="ru"?"/blog":"/blog/shipping-usa-georgia")}>{t.shippingLink}<Arrow/></Link>
    </section>}
    {enabled("why")&&<section id="our-team" className="svc-team"><div className="container svc-split svc-section">
      <div><div className="svc-kicker">{custom("why_us",t.team)}</div>
        <h2><strong>25–30</strong> {t.years}</h2>
        <p>{t.teamText}</p><p>{t.teamSupport}</p>
        {custom("why_us_i1_text")&&<p>{c.why_us_i1_text}</p>}
        <Link className="svc-link" href={href("/about")}>{t.more}<Arrow/></Link>
      </div>
      {teamImage&&<figure className="svc-photo"><img src={teamImage} loading="lazy" referrerPolicy="no-referrer" width="1000" height="667" alt=""/></figure>}
    </div></section>}
    <section className="container svc-section svc-faq">
      <div><h2>{t.faqTitle}</h2><Link href={href("/blog")} className="svc-link">{t.blog}<Arrow/></Link></div>
      <Rows rows={t.questions}/>
    </section>
    <section id="consultation" className="svc-inquiry"><div className="container svc-section svc-split">
      <div><div className="svc-kicker">{t.contact}</div><h2>{t.contactTitle}</h2><p>{t.contactText}</p>
        <a className="svc-phone" href={company.phoneHref}>{company.phone}</a>
        <div className="svc-actions"><Link className="svc-link" href={href("/contact")}>{t.contactLink}<Arrow/></Link>
          {shown(c,"contact.social.enabled")&&<a className="svc-link" href={companyLinks.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>}
        </div>
      </div>
      {hasForm&&<EnquiryForm heading={t.formTitle} intro={t.formText} defaultSubject={t.subject}/>}
    </div></section>
    {enabled("sell")&&<SellCar/>}
  </div>;
}
