import Link from "next/link";
import {getLocale} from "../lib/requestLocale";
import {localizedHref} from "../lib/locale";
import {directory,modelFilters,type Pair} from "../lib/modelDirectory";
import {getCatalog} from "../lib/catalog";
import {catalogHref,defaultFilters} from "../lib/catalogFilters";
import {comparisons} from "../lib/journal/comparisons";
import type {Story} from "../lib/journal/stories";
import {Matches} from "./Matches";
import {ModelLinks,rankedModels} from "./Discovery";

const comparisonSlugs:Record<string,string>={"family-car":"rav4-vs-cr-v","sedan-or-suv":"camry-vs-accord","trim-levels":"bmw-x5-vs-gle","used-ev-battery":"tesla-model-3-vs-y","tbilisi-or-auction":"sportage-vs-tucson"};
export async function StoryMarket({article:a}:{article:Story}){
 const locale=await getLocale(),href=(s:string)=>localizedHref(s,locale);
 const t=(ka:string,en:string,ru:string)=>({ka,en,ru}[locale]);
 const pair=comparisons.find(c=>c.slug===a.slug||c.slug===comparisonSlugs[a.slug]);
 const picks:Pair[]=pair?pair.models.map(name=>directory.find(m=>m.make+" "+m.model===name)!):[];
 if(!pair&&a.slug==="toyota-4runner-2027")picks.push({make:"Toyota",model:"4Runner"});
 if(!picks.length&&a.topic!=="electric"&&a.topic!=="news")picks.push(...(await rankedModels()).slice(0,1));
 if(!picks.length&&a.topic==="news"){
   const brand=a.slug.includes("porsche")?"Porsche":a.slug.includes("toyota")?"Toyota":"";
   if(brand)picks.push({make:brand,model:""});
 }
 const queries=picks.length?picks.map(p=>modelFilters(p)):[defaultFilters()];
 const electric=a.topic==="electric"&&!picks.length;
 const results=await Promise.all(queries.map(f=>getCatalog({...f,sort:"newest"},electric)));
 const items=results.flatMap(c=>c?.items.slice(0,4/queries.length)??[]);
 const back=picks.length===1?catalogHref(queries[0]):electric?"/electric":"/search";
 return <section className="story-matches"><div className="discover-head">
  <h2>{pair?pair.models.join(" / "):t("შეთავაზებები კატალოგიდან","From the catalog","Из каталога")}</h2>
  <Link className="discover-action" href={href("/contact")}>{t("მოითხოვე შერჩევა","Get help choosing","Помощь с выбором")} ↗</Link>
 </div>
 {items.length>0&&<Matches items={items} locale={locale} back={back}/>}
 {picks.length>0&&picks[0].model?<ModelLinks models={picks}/>:<Link href={href(back)} className="discover-action">{t("ყველა შეთავაზება","Browse listings","Все предложения")} ↗</Link>}
 {pair&&pair.slug!==a.slug&&locale!=="ru"&&<Link className="discover-action" href={href("/blog/"+pair.slug)}>{pair[locale][0]} ↗</Link>}
 </section>;
}
