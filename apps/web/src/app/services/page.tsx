import Link from 'next/link';
import {ServiceDescription,WhyAuto1,SellCar} from '../../components/CompanyContent';
import {getSiteContent,buyingStepsFromValues,shown} from '../../lib/siteContent';
export async function generateMetadata(){return {title:'მომსახურება',description:(await getSiteContent()).values.detailed_text_hand_i3,alternates:{canonical:'/services'}};}
export default async function Services(){const {values:c}=await getSiteContent(),steps=buyingStepsFromValues(c);return <>
 <section className={'about-hero'+(c['services.image']?' has-cms-media':'')}>{c['services.image']&&<img className="cms-hero-media" src={c['services.image']} alt="" referrerPolicy="no-referrer"/>}<div className="container"><span className="eyebrow">AUTO1 · მომსახურება</span><h1 style={{whiteSpace:'pre-line'}}>{c['services.title']}</h1><p>{c['services.intro']}</p></div></section>
 <div className="container services-page">{shown(c,'services.description.enabled')&&<ServiceDescription/>}{shown(c,'services.steps.enabled')&&<section className="purchase-guide"><h2>{c.buy_dream_car}</h2><p>{c.buy_dream_car_descr}</p><ol>{steps.map((step,i)=><li key={i}><span>0{i+1}</span><div><h3>{step.title}</h3><p>{step.text}</p><Link href={step.href} className="text-link">{step.title} ↗</Link></div></li>)}</ol></section>}</div>
 {shown(c,'services.why.enabled')&&<WhyAuto1/>}{shown(c,'services.sell.enabled')&&<SellCar/>}</>;}
