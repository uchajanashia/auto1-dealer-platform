import Link from "next/link";
import {getLocale} from "../../lib/requestLocale";
import {localizedHref} from "../../lib/locale";
import {localizedMetadata} from "../../lib/localizedMetadata";
import {requestCatalogOptions} from "../../lib/requestCatalog";
import {activeModels} from "../../lib/modelDirectory";
import {BrandLogo} from "../../components/BrandLogo";
export const dynamic="force-dynamic";
const title={ka:"ავტომობილები მოდელის მიხედვით",en:"Cars by model",ru:"Автомобили по моделям"};
export async function generateMetadata(){
 const locale=await getLocale();
 return localizedMetadata({title:title[locale],description:{ka:"აირჩიე ავტომობილის მარკა და მოდელი. შეადარე ამერიკული აუქციონების მიმდინარე შეთავაზებები და მოითხოვე ჩამოყვანის ხარჯების დათვლა.",en:"Browse US auction cars by make and model and request a delivery estimate for Georgia.",ru:"Сравните автомобили из США по марке и модели и запросите расчёт доставки в Грузию."}[locale],alternates:{canonical:"/models"}});
}
export default async function Models(){
 const locale=await getLocale(),href=(p:string)=>localizedHref(p,locale);
 const models=activeModels(await requestCatalogOptions(false));
 const makes=Array.from(new Set(models.map(m=>m.make))).sort();
 return <div className="container model-directory"><div className="discover-head"><h1>{title[locale]}</h1>
 <Link href={href("/popular")} className="discover-action">{{ka:"ყველაზე ძებნადი",en:"Most searched",ru:"Популярные"}[locale]} ↗</Link></div>
 {!models.length&&<Link href={href("/search")}>{{ka:"კატალოგის ნახვა",en:"Browse catalog",ru:"Открыть каталог"}[locale]} ↗</Link>}
 {makes.map(make=><section key={make}><h2><BrandLogo make={make}/>{make}</h2><div>{models.filter(m=>m.make===make).map(m=><Link key={m.path} prefetch={false} href={href(m.path)}>{m.model} ↗</Link>)}</div></section>)}</div>;
}
