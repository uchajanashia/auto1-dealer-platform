import Link from "next/link";
import {cache} from "react";
import {notFound} from "next/navigation";
import {getLocale} from "../../../../lib/requestLocale";
import {localizedHref} from "../../../../lib/locale";
import {localizedMetadata} from "../../../../lib/localizedMetadata";
import {jsonLd,siteUrl} from "../../../../lib/seo";
import {comparisons} from "../../../../lib/journal/comparisons";
import {directory,modelFilters,modelCopy,tips,activeModels} from "../../../../lib/modelDirectory";
import {requestCatalogOptions} from "../../../../lib/requestCatalog";
import {getCatalog} from "../../../../lib/catalog";
import {CatalogSection} from "../../../../components/catalog";
import {ModelLinks} from "../../../../components/Discovery";
import "../../../search/search-filters.css";

export const dynamic="force-dynamic";
type Props={params:Promise<{make:string;model:string}>};
const resolve=cache(async(make:string,model:string)=>{
 const match=directory.find(m=>m.path==="/models/"+make+"/"+model);
 if(!match)notFound();
 const [locale,options]=await Promise.all([getLocale(),requestCatalogOptions(false)]);
 const models=activeModels(options),entry=models.find(m=>m.path===match.path)??match;
 const filters=modelFilters(entry),catalog=await getCatalog(filters);
 return {locale,entry,models,filters,catalog,copy:modelCopy(entry,locale)};
});
async function read({params}:Props){const {make,model}=await params;return resolve(make,model);}
export async function generateMetadata(props:Props){
 const {entry,catalog,copy}=await read(props);
 return localizedMetadata({...copy,alternates:{canonical:entry.path},robots:{index:Boolean(catalog?.items.length),follow:true}});
}
export default async function Page(props:Props){
 const {entry:m,models,catalog,filters,locale,copy}=await read(props);
 const t=(ka:string,en:string,ru:string)=>({ka,en,ru}[locale]),href=(p:string)=>localizedHref(p,locale);
 const related=models.filter(other=>other.group===m.group&&other.path!==m.path).slice(0,5);
 const comparison=comparisons.find(c=>c.models.includes(m.make+" "+m.model));
 const trail=[[t("მთავარი","Home","Главная"),"/"],[t("მოდელები","Models","Модели"),"/models"],[m.make+" "+m.model,m.path]];
 const schema={"@context":"https://schema.org","@graph":[
  {"@type":"BreadcrumbList",itemListElement:trail.map(([name,url],i)=>({"@type":"ListItem",position:i+1,name,item:siteUrl+href(url)}))},
  {"@type":"ItemList",name:copy.title,itemListElement:catalog?.items.map((car,i)=>({"@type":"ListItem",position:i+1,url:siteUrl+href("/details/"+car.id),name:car.title}))??[]}
 ]};
 return <>
  <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(schema)}}/>
  <div className="container model-intro">
   <Link href={href("/models")} className="discover-label">← {trail[1][0]}</Link>
   <div className="discover-head"><h1>{copy.title}</h1>
    <Link className="discover-action" href={href("/contact")}>{t("მოითხოვე ხარჯთაღრიცხვა","Request a quote","Запросить расчёт")} ↗</Link></div>
   <p>{tips[m.group][locale]}</p>
  </div>
  <CatalogSection filters={filters} search initialCatalog={catalog} directoryPage/>
  <div className="container model-more"><h2>{t("შეადარე სხვა მოდელებს","Compare similar models","Сравните другие модели")}</h2>
    <Link className="discover-action" href={href(locale==="ru"?"/blog/vin-kodi-da-misi-sazghvrebi":m.group==="ev"?"/blog/used-ev-battery":"/blog/us-car-import-cost")}>{t("მყიდველის გზამკვლევი","Buyer's guide","Руководство покупателя")} ↗</Link></div>
  {comparison&&locale!=="ru"&&<div className="container"><Link className="discover-action" href={href("/blog/"+comparison.slug)}>{comparison[locale][0]} ↗</Link></div>}
  <ModelLinks models={related}/>
 </>;
}
