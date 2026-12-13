import {Suspense} from "react";
import {AnalyticsConsent} from "../components/AnalyticsConsent";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import {connection} from "next/server";
import "./styles.css";
import "./discovery.css";
import "./app-tools.css";
import {InstallNudge} from "../components/AppTools";
import "./company-content.css";
import "./compact-cards.css";
import "./home-header.css";
import {getSiteContent,getCompanyContent,shown} from "../lib/siteContent";
import {SitePreviewGuard} from "../components/SitePreviewGuard";
import {Newsletter} from "../components/Newsletter";
import {SiteActivity} from "../components/SiteActivity";
import {LocaleProvider,LocalizedContent,LanguageSwitcher} from "../components/LocalizedContent";
import {getLocale} from "../lib/requestLocale";
import {headers} from "next/headers";
import {translate} from "../lib/translations";
import {siteUrl} from "../lib/seo";
import {requestIsIndexable} from "../lib/localizedMetadata";
import {localeRoute} from "../lib/locale";
import {VehicleIcon} from "../components/VehicleIcon";
export const viewport: Viewport = { themeColor: "#04247B" };
export async function generateMetadata():Promise<Metadata>{await connection();const [{values,source},locale]=await Promise.all([getSiteContent(),getLocale()]);const positioning=translate(values.positioning,locale);const description=positioning;return {robots:source==="preview"||!(await requestIsIndexable())?{index:false,follow:false}:undefined,referrer:source==="preview"?"no-referrer":undefined,metadataBase:new URL(siteUrl),title:{default:"AUTO1 — "+positioning,template:"%s | AUTO1"},description,openGraph:{type:"website",locale:{ka:"ka_GE",en:"en_US",ru:"ru_RU"}[locale],siteName:"AUTO1",title:"AUTO1 — "+positioning,description}};}
export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const [{values:copy,source},{company,companyLinks}]=await Promise.all([getSiteContent(),getCompanyContent()]);
  const positioning=copy.positioning;const preview=source==="preview";const locale=await getLocale();const path=(await headers()).get("x-auto1-path")??"/";
  const inElectric=localeRoute(path).path==="/electric";
  const electricLink=<Link href="/electric" className="nav-electric" aria-current={inElectric?"page":undefined}><VehicleIcon name="bolt"/>ელექტრო</Link>;
  return <html lang={locale}>
    <head>
      <link rel="shortcut icon" href="/favicon.ico" />
      {[16, 32, 48, 96].map(size => (
        <link key={size} rel="icon" href={`/favicon-${size}.png`} type="image/png" sizes={`${size}x${size}`} />
      ))}
      <link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
      <link rel="manifest" href="/site.webmanifest" />
    </head>
    <body><LocaleProvider locale={locale}><LocalizedContent><SiteActivity trackVisits={!preview}><SitePreviewGuard active={preview}/><a className="skip-link" href="#main">შინაარსზე გადასვლა</a>
    <header className="header"><div className="container header-inner"><Link className="brandmark" href="/" aria-label="AUTO1 მთავარი"><img className="logo" src="/assets/logo_AUTO1.png" alt="AUTO1" width="150" height="48" /></Link>
      <nav className="desktop-navigation" aria-label="მთავარი ნავიგაცია"><Link href="/search" className="nav-catalog" aria-label="ავტომობილები">ავტომობილები<span aria-hidden="true">↗</span></Link>{electricLink}<Link href="/brands">ბრენდები</Link><Link href="/services">მომსახურება</Link><Link href="/blog">{{ka:"ბლოგი",en:"Blog",ru:"Блог"}[locale]}</Link><Link href="/contact">კონტაქტი</Link></nav><details className="header-menu"><summary>მენიუ <span aria-hidden="true">☰</span></summary><nav aria-label="მობილური ნავიგაცია"><a href="/">მთავარი</a><a href="/search" className="nav-catalog" aria-label="ავტომობილები">ავტომობილები<span aria-hidden="true">↗</span></a>{electricLink}<a href="/brands">ბრენდები</a><a href="/models">{{ka:"მოდელები",en:"Models",ru:"Модели"}[locale]}</a><a href="/popular">{{ka:"ყველაზე ძებნადი",en:"Most searched",ru:"Популярные"}[locale]}</a><a href="/saved">{{ka:"შენახული",en:"Saved",ru:"Сохранённое"}[locale]}</a><a href="/services">მომსახურება</a><a href="/blog">{{ka:"ბლოგი",en:"Blog",ru:"Блог"}[locale]}</a><a href="/contact">კონტაქტი</a></nav></details><LanguageSwitcher path={path}/><a className="header-phone" href={company.phoneHref} aria-label={"AUTO1: "+company.phone}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 3 3 5-2 2c1.7 3.2 2.8 4.3 6 6l2-2 5 3-1 4C10 22 2 14 3 4Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/></svg><span>{company.phone}</span></a></div></header>
    <main id="main">{process.env.AUTO1_DISCOVERY_DEMO==="1"&&<p className="demo-line">{{ka:"ლოკალური დემო · მანქანები, ფოტოები და რეიტინგი საცდელია",en:"Local demo · Sample listings, photos and ranking",ru:"Локальная версия · Пример каталога, фотографий и рейтинга"}[locale]}</p>}{children}</main>{shown(copy,"general.newsletter.enabled")&&<div><Newsletter title={copy["newsletter.title"]} description={copy["newsletter.description"]}/></div>}{shown(copy,"general.footer.enabled")&&<footer><div className="container footer-inner"><div className="footer-brand"><Link href="/" aria-label="AUTO1 მთავარი"><img src="/assets/logo_AUTO1.png" width="156" height="48" alt="AUTO1" /></Link><p>{positioning}</p></div><div><h2>აღმოაჩინე</h2><Link href="/search">ავტომობილები</Link><Link href="/brands">პოპულარული ბრენდები</Link><Link href="/models">{{ka:"მოდელები",en:"Models",ru:"Модели"}[locale]}</Link><Link href="/popular">{{ka:"ყველაზე ძებნადი",en:"Most searched",ru:"Популярные"}[locale]}</Link><Link href="/saved">{{ka:"შენახული",en:"Saved",ru:"Сохранённое"}[locale]}</Link><Link href="/services">მომსახურება</Link><Link href="/blog">{{ka:"AUTO1-ის ბლოგი",en:"AUTO1 blog",ru:"Блог AUTO1"}[locale]}</Link><Link href="/about">AUTO1-ის შესახებ</Link></div><div><h2>დაგვიკავშირდი</h2><a href={company.phoneHref}>{company.phone}</a><a href={"mailto:"+company.email}>{company.email}</a><span>{company.address}</span><a href={companyLinks.facebook} target="_blank" rel="noopener noreferrer">Facebook ↗</a><a href={companyLinks.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a></div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} AUTO1. ყველა უფლება დაცულია</span><span>{copy["footer.tagline"]}</span></div></footer>}<Suspense fallback={null}><AnalyticsConsent enabled={!preview}/>{!preview&&<InstallNudge/>}</Suspense></SiteActivity></LocalizedContent></LocaleProvider></body></html>;
}
