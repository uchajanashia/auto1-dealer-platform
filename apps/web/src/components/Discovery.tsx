import Link from "next/link";
import {cache} from "react";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {getLocale} from "../lib/requestLocale";
import {localizedHref} from "../lib/locale";
import {requestCatalogOptions} from "../lib/requestCatalog";
import {activeModels,modelHref,type Pair} from "../lib/modelDirectory";
import {BrandLogo} from "./BrandLogo";

export const rankedModels=cache(async():Promise<Pair[]>=>{
  try{
    let data:unknown;
    const folder=process.env.AUTO1_JOURNAL_DIR;
    if(folder){
      const snapshot=JSON.parse(await readFile(join(folder,".popular-models.json"),"utf8"));
      if(!Number.isInteger(snapshot.generated)||Math.abs(Date.now()/1000-snapshot.generated)>3600)return [];
      data=snapshot.models;
    }else{
      const result=await fetch(new URL("/api/v1/catalog/popular-models",process.env.CORE_API_URL??"http://127.0.0.1:8080"),{next:{revalidate:300},signal:AbortSignal.timeout(1400)});
      if(!result.ok)return [];
      data=await result.json();
    }
    if(!Array.isArray(data)||data.length>50)return [];
    const options=await requestCatalogOptions(false);
    return data.filter(p=>p&&options?.makes.some(m=>m.name===p.make&&m.models.includes(p.model))).map(({make,model})=>({make,model})).slice(0,50);
  }catch{return [];}
});

export async function ModelLinks({models}:{models:Pair[]}){
  const locale=await getLocale();
  if(!models.length)return null;
  return <div className="container model-links">{models.map(m=><Link prefetch={false} key={modelHref(m)} href={localizedHref(modelHref(m),locale)}>{m.make} {m.model} ↗</Link>)}</div>;
}
export async function Ranking({home=false}:{home?:boolean}){
  const [locale,ranked,options]=await Promise.all([getLocale(),rankedModels(),requestCatalogOptions(false)]);
  const t=(ka:string,en:string,ru:string)=>({ka,en,ru}[locale]);
  const valid=ranked.length>0;
  const list=valid?ranked:activeModels(options).sort((a,b)=>a.model.localeCompare(b.model));
  const Title=home?"h2":"h1";
  return <section className={"container discover-rank"+(home?" on-home":"")}>
    <div className="discover-head"><div><p className="discover-label">AUTO1 / {valid?t("ბოლო 30 დღე","Last 30 days","За 30 дней"):t("კატალოგი","Catalog","Каталог")}</p>
    <Title>{home&&!valid?t("შეარჩიე მოდელი","Browse models","Выбрать модель"):t("ყველაზე ძებნადი მოდელები","Most searched models","Популярные модели")}</Title></div>
    <Link className="discover-action" href={localizedHref(home&&valid?"/popular":"/models",locale)}>{home&&valid?t("სრული სია","Full ranking","Весь список"):t("ყველა მოდელი","All models","Все модели")} ↗</Link></div>
    {!home&&<p className="discover-info">{valid?t("ერთი ბრაუზერიდან ერთი მოდელის განმეორებით ძიებას ერთხელ ვითვლით. სიაშია მოდელები, რომლებიც მინიმუმ სამი ბრაუზერიდან მოძებნეს.","Each browser counts once per model. Models need searches from at least three browsers.","Учитываем один поиск модели с каждого браузера. Для попадания в список нужно минимум три браузера."):t("რეიტინგისთვის ჯერ საკმარისი ძიებები არ დაგროვილა. შეგიძლია გადახედო კატალოგს.","There are not enough searches for a ranking yet. Browse the catalog below.","Пока недостаточно данных для рейтинга. Посмотрите модели в каталоге.")}</p>}
    <ol className="model-rows">{list.slice(0,home?6:50).map((m,i)=><li key={modelHref(m)}><Link href={localizedHref(modelHref(m),locale)} prefetch={false}>
      {valid&&<span className="model-num">{String(i+1).padStart(2,"0")}</span>}<BrandLogo make={m.make}/><strong>{m.make} {m.model}</strong><span aria-hidden="true">↗</span></Link></li>)}</ol>
  </section>;
}
