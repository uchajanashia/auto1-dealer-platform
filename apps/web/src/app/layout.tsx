import type { Metadata } from "next";
import Link from "next/link";
import {connection} from "next/server";
import "./styles.css";
import "./company-content.css";
import "./compact-cards.css";
import "./home-header.css";
import {getSiteContent,getCompanyContent,shown} from "../lib/siteContent";
import {SitePreviewGuard} from "../components/SitePreviewGuard";
import {Newsletter} from "../components/Newsletter";
import {SiteActivity} from "../components/SiteActivity";
export async function generateMetadata():Promise<Metadata>{await connection();const {values,source}=await getSiteContent();const positioning=values.positioning;const description=positioning+". ავტომობილის შერჩევა, ტექნიკური შემოწმება, ტრანსპორტირება, დაზღვევა და უფასო კონსულტაცია.";return {robots:source==="preview"?{index:false,follow:false}:undefined,referrer:source==="preview"?"no-referrer":undefined,metadataBase:new URL("https://auto1.ge"),title:{default:"AUTO1 — "+positioning,template:"%s | AUTO1"},description,openGraph:{type:"website",locale:"ka_GE",siteName:"AUTO1",title:"AUTO1 — "+positioning,description}};}
export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const [{values:copy,source},{company,companyLinks}]=await Promise.all([getSiteContent(),getCompanyContent()]);
  const positioning=copy.positioning;const preview=source==="preview";
  return <html lang="ka"><body><SiteActivity trackVisits={!preview}><SitePreviewGuard active={preview}/><a className="skip-link" href="#main">შინაარსზე გადასვლა</a>
    <header className="header"><div className="container header-inner"><Link className="brandmark" href="/" aria-label="AUTO1 მთავარი"><img className="logo" src="/assets/logo_AUTO1.png" alt="AUTO1" width="150" height="48" /></Link>
      <nav className="desktop-navigation" aria-label="მთავარი ნავიგაცია"><Link href="/search" className="nav-catalog" aria-label="ავტომობილები">ავტომობილები<span aria-hidden="true">↗</span></Link><Link href="/brands">ბრენდები</Link><Link href="/services">მომსახურება</Link><Link href="/blog">გზამკვლევი</Link><Link href="/about">ჩვენ შესახებ</Link><Link href="/contact">კონტაქტი</Link></nav><details className="header-menu"><summary>მენიუ <span aria-hidden="true">☰</span></summary><nav aria-label="მობილური ნავიგაცია"><a href="/">მთავარი</a><a href="/search" className="nav-catalog" aria-label="ავტომობილები">ავტომობილები<span aria-hidden="true">↗</span></a><a href="/brands">ბრენდები</a><a href="/services">მომსახურება</a><a href="/blog">გზამკვლევი</a><a href="/about">ჩვენ შესახებ</a><a href="/contact">კონტაქტი</a></nav></details><a className="header-phone" href={company.phoneHref} aria-label={"AUTO1: "+company.phone}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 3 3 5-2 2c1.7 3.2 2.8 4.3 6 6l2-2 5 3-1 4C10 22 2 14 3 4Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/></svg><span>{company.phone}</span></a></div></header>
    <main id="main">{children}</main>{shown(copy,"general.newsletter.enabled")&&<div><Newsletter title={copy["newsletter.title"]} description={copy["newsletter.description"]}/></div>}{shown(copy,"general.footer.enabled")&&<footer><div className="container footer-inner"><div className="footer-brand"><Link href="/" aria-label="AUTO1 მთავარი"><img src="/assets/logo_AUTO1.png" width="156" height="48" alt="AUTO1" /></Link><p>{positioning}</p></div><div><h2>აღმოაჩინე</h2><Link href="/search">ავტომობილები</Link><Link href="/brands">პოპულარული ბრენდები</Link><Link href="/services">მომსახურება</Link><Link href="/blog">AUTO1-ის გზამკვლევი</Link><Link href="/about">AUTO1-ის შესახებ</Link></div><div><h2>დაგვიკავშირდი</h2><a href={company.phoneHref}>{company.phone}</a><a href={"mailto:"+company.email}>{company.email}</a><span>{company.address}</span><a href={companyLinks.facebook} target="_blank" rel="noopener noreferrer">Facebook ↗</a><a href={companyLinks.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a></div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} AUTO1. ყველა უფლება დაცულია</span><span>{copy["footer.tagline"]}</span></div></footer>}</SiteActivity></body></html>;
}
