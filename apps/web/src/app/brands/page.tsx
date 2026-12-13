import {getLocale} from "../../lib/requestLocale";
import {pageMetadata} from "../../lib/pageCopy";
import {LocalizedContent} from "../../components/LocalizedContent";
import {localizedMetadata} from "../../lib/localizedMetadata";
import {modelHref} from "../../lib/modelDirectory";
import {BrandLogo} from "../../components/BrandLogo";
import Link from "next/link";
import { getCatalogOptions } from "../../lib/catalog";
import { popularMakes,copy } from "../../lib/auto1Content";
export const dynamic="force-dynamic";
export async function generateMetadata(){return localizedMetadata({...pageMetadata("brands",await getLocale()),alternates:{canonical:"/brands"}});}
export default async function Brands(){const options=await getCatalogOptions();const makes=[...new Map([...popularMakes,...(options?.makes.map(make=>make.name)??[])].map(name=>[name.toLocaleLowerCase(),name])).values()].sort((a,b)=>a.localeCompare(b));
  return <LocalizedContent>{<section className="container brands-page"><p className="eyebrow">AUTO1 · კატალოგი</p><h1>{copy.l_popular_makes}</h1><p>აირჩიე მწარმოებელი და გადახედე მის ავტომობილებს.</p><Link className="text-link" href="/models">{{ka:"მოდელების ნახვა",en:"Browse models",ru:"Все модели"}[await getLocale()]} ↗</Link><div className="brands-directory">{makes.map(make=><section key={make}><h2><Link href={`/search?make=${encodeURIComponent(make)}`} prefetch={false}><BrandLogo make={make}/><span>{make}</span></Link></h2><div>{options?.makes.find(item=>item.name===make)?.models.slice(0,8).map(model=><Link key={model} prefetch={false} href={modelHref({make,model})}>{model}</Link>)}</div></section>)}</div></section>}</LocalizedContent>;
}
