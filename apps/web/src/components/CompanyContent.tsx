import {LocalizedContent} from "./LocalizedContent";
import {BrandLogo} from "./BrandLogo";
import Link from "next/link";
import {popularMakes} from "../lib/auto1Content";
import {getSiteContent} from "../lib/siteContent";

export async function WhyAuto1(){const {values:copy}=await getSiteContent();const reasons=[copy.why_us_i1_title,copy.why_us_i2_title,copy.why_us_i3_title];return <LocalizedContent>{<section className="company-reasons container" aria-labelledby="why-auto1-title" data-home-reveal>
  <div className="company-section-heading"><span className="eyebrow">{copy.trusted_group}</span><h2 id="why-auto1-title">{copy.why_us}</h2><p>{copy.why_us_i1_text}</p></div>
  <ol className="reason-list">{reasons.map((reason,index)=><li key={reason}>{copy[`why.image${index+1}`]!==""&&<figure className="reason-photo"><img referrerPolicy="no-referrer" src={copy[`why.image${index+1}`]||`/assets/reasons/${["team","tailored","transparent"][index]}-1000.webp`} sizes="(max-width: 760px) calc(100vw - 36px), (max-width: 1300px) 30vw, 400px" alt="" width="1000" height="667" loading="lazy" decoding="async" /></figure>}<div className="reason-caption"><span>0{index+1}</span><h3>{reason}</h3></div></li>)}</ol>
</section>}</LocalizedContent>;}
export async function ServiceDescription({compact=false}:{compact?:boolean}){const {values:copy}=await getSiteContent();const services=[copy.detailed_text_hand_i4,copy.detailed_text_hand_i5,copy.detailed_text_hand_i6,copy.detailed_text_hand_i7,copy.detailed_text_hand_i8];return <LocalizedContent>{<section className={"service-description"+(compact?" is-compact":"")}>
  <h2>{copy.detailed_text_hand_i1}</h2><p>{copy.detailed_text_hand_i2}</p><p>{copy.detailed_text_hand_i3}</p>
  <ul className="service-benefits">{services.map(service=><li key={service}>{service}</li>)}</ul>
  {compact&&<Link className="text-link" href="/services">ყველა მომსახურება <span aria-hidden="true">↗</span></Link>}
</section>}</LocalizedContent>;}
export async function PopularMakes(){const {values:copy}=await getSiteContent();return <LocalizedContent>{<section className="popular-makes container" data-home-reveal><div className="company-section-heading"><h2>{copy["home.makes.title"]??copy.l_popular_makes}</h2><Link href="/brands" className="text-link">ყველას ნახვა ↗</Link></div><div className="make-links">{popularMakes.map(make=><Link href={`/search?make=${encodeURIComponent(make)}`} prefetch={false} key={make}><BrandLogo make={make}/><span className="make-name">{make}</span></Link>)}</div></section>}</LocalizedContent>;}
export async function SellCar(){const {values:copy}=await getSiteContent();return <LocalizedContent>{<section className="sell-car"><div className="container sell-car-inner" data-home-reveal><div><span className="eyebrow">AUTO1 · ყიდვა და გაყიდვა</span><h2>{copy.sell_car}</h2><p>{copy.sell_car_descr}</p></div><Link className="button" href="/contact?topic=sell">გაყიდვაში დახმარება <span aria-hidden="true">↗</span></Link></div></section>}</LocalizedContent>;}
