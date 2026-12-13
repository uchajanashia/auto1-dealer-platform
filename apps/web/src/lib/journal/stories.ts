import type {Locale} from "../locale";
import {blogArticlesFromValues, type BlogArticle} from "../blog";
import {formatDate,topics,type Topic,type StoryCard} from "./labels";
import {comparisons} from "./comparisons";
import photos from "./photos.json";
import stories from "./stories.json";
import buyerGuides from "./buyerGuides.json";

const sources:Record<string,[string,string]>={
  rs:["RS.ge","https://www.rs.ge/CarClearance"],
  runner:["Toyota USA · 25.11.2026","https://pressroom.toyota.com/the-2027-toyota-4runner-legendary-capability-refined-for-the-road-ahead/"],
  ev:["U.S. Department of Energy","https://afdc.energy.gov/vehicles/electric"],
  title:["NMVTIS","https://vehiclehistory.bja.ojp.gov/nmvtis_consumers"],
  porsche:["Porsche · 24.11.2026","https://newsroom.porsche.com/en/2026/products/porsche-all-electric-718-boxster-development-43799.html"],
  mirai:["Toyota USA · 01.12.2026","https://pressroom.toyota.com/2027-toyota-mirai-hydrogen-innovation-meets-refined-performance/"],
  battery:["U.S. Department of Energy","https://afdc.energy.gov/vehicles/electric-maintenance"],
  flood:["NHTSA","https://www.nhtsa.gov/hurricane-and-flood-damaged-vehicles"],
  charging:["U.S. Department of Energy","https://afdc.energy.gov/fuels/electricity-stations"],
  mileage:["NHTSA","https://www.nhtsa.gov/vehicle-safety/odometer-fraud"],
  ftc:["FTC","https://consumer.ftc.gov/articles/buying-used-car-dealer"],
  range:["EPA","https://www.epa.gov/greenvehicles/fuel-economy-and-ev-range-testing"],
  recalls:["NHTSA","https://www.nhtsa.gov/recalls"],
  seats:["NHTSA","https://www.nhtsa.gov/vehicle-safety/car-seats-and-booster-seats"],
  tires:["NHTSA","https://www.nhtsa.gov/vehicle-safety/tires"],
  decoder:["NHTSA · vPIC","https://vpic.nhtsa.dot.gov/decoder/"],
};
const guides:Record<string,[Topic,string]>={
  "daunagebeli-avtomobilis-shercheva":["checks","ftc"],
  "manqanebis-dzieba-filtrebit":["choice","services"],
  "vin-kodi-da-misi-sazghvrebi":["checks","decoder"],
};
export type Story=BlogArticle & StoryCard & {credit:string;photoUrl:string;source?:[string,string];published?:string;automated?:boolean};
export type Edition=Pick<BlogArticle,"title"|"intro"|"sections">;
export type Bulletin={slug:string;photo:string;published:string;source:[string,string];ka:Edition;en:Edition;topic?:Topic};
function photoFor(id:string,locale:Locale) {
  const {credit,url,alt}=photos[id as keyof typeof photos];
  return {credit,photoUrl:url,alt:locale==="ru"&&"ru" in alt?alt.ru:locale==="en"?alt.en:alt.ka,image:"/assets/journal/"+id+".webp"};
}
export const originalSources=stories.map(s=>sources[s.source]?.[1]).filter(Boolean);
export function journalStories(locale:Locale,values:Record<string,string>,news:Bulletin[]=[]):Story[] {
  const archive=blogArticlesFromValues(values).map(a=>{
    const [topic,key]=guides[a.slug];
    return {...a,topic,source:sources[key],...photoFor(a.slug,locale)};
  });
  if(locale==="ru")return archive;
  const practical:Story[]=buyerGuides.map(g=>({
    ...g[locale],slug:g.slug,topic:g.topic as Topic,category:topics[g.topic as Topic][locale],description:g[locale].intro,
    published:"2026-12-14",modified:"2026-12-14",source:[g.source[0],locale==="en"&&g.source[1]==="https://auto1.ge/services"?"https://auto1.ge/en/services":g.source[1]],
    image:"/assets/journal/"+g.slug+".webp",alt:g.alt[locale],credit:g.credit,photoUrl:g.photoUrl,
  }));
  const features=stories.map(s=>({
    ...s[locale],slug:s.slug,topic:s.topic as Topic,category:topics[s.topic as Topic][locale],
    description:s[locale].intro,published:"2026-12-14",modified:s.modified,source:sources[s.source],...photoFor(s.slug,locale)
  }));
  const latest=news.map(n=>({
    ...n[locale],slug:n.slug,topic:n.topic??"news" as const,category:topics[n.topic??"news"][locale],description:n[locale].intro,
    published:n.published,modified:n.published,source:n.source,automated:true,...photoFor(n.photo,locale)
  }));
  const pairs= comparisons.map(c=>{
    const [title,intro,first,p1,second,p2]=c[locale];
    return {title,intro,slug:c.slug,category:topics.comparison[locale],topic:"comparison" as const,description:intro,
      sections:[{title:first,paragraphs:[p1]},{title:second,paragraphs:[p2]}],
      ...photoFor(c.photo,locale),published:"2026-12-14",modified:"2026-12-14"};
  });
  return [...latest,...practical,...features,...pairs,...archive];
}
export function summary({slug,topic,title,category,description,image,alt,modified}:Story,locale:Locale):StoryCard{
  return {slug,topic,title,category,description,image,alt,modified,dateLabel:modified?formatDate(modified,locale):undefined};
}
export function relatedStories(article:Story,all:Story[]) {
  const rest=all.filter(a=>a.slug!==article.slug);
  const next:Record<string,string[]>={
    "choose-car-import-company-georgia":["on-site-car-inspection-usa","us-car-auction","shipping-usa-georgia"],
    "on-site-car-inspection-usa":["condition-report","vin-kodi-da-misi-sazghvrebi","choose-car-import-company-georgia"],
    "poti-car-collection":["shipping-usa-georgia","georgia-car-clearance","choose-car-import-company-georgia"],
    "shipping-usa-georgia":["poti-car-collection"],
    "condition-report":["on-site-car-inspection-usa"],
    "us-car-auction":["choose-car-import-company-georgia"],
  };
  const preferred=(next[article.slug]??[]).map(slug=>rest.find(s=>s.slug===slug)).filter((s):s is Story=>!!s);
  return [...new Set([...preferred,...rest.filter(a=>a.topic===article.topic),...rest])].slice(0,3);
}
export function destination(topic:Topic,locale:Locale) {
  const [path,ka,en,ru]={
    import:["/services#consultation","გაიარე კონსულტაცია","Discuss your import","Получить консультацию"],
    electric:["/electric","შეადარე ელექტრომობილები","Compare electric cars","Сравнить электромобили"],
    checks:["/search","მოძებნე მანქანა VIN კოდით","Search cars by VIN","Поиск по VIN"],
    auction:["/search","ნახე ამერიკული აუქციონის ლოტები","Browse US auction cars","Автомобили на аукционе"],
    choice:["/brands","შეარჩიე მარკა და მოდელი","Choose a make and model","Выбрать марку и модель"],
    comparison:["/models","შეადარე მოდელები","Compare models","Сравнить модели"],
    news:["/search","ნახე ავტომობილები კატალოგში","Browse available cars","Перейти в каталог"],
  }[topic];
  return {path,label:{ka,en,ru}[locale]};
}
