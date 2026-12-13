import type {CatalogOptions} from "./catalog";
import {catalogHref,defaultFilters,type CatalogFilters} from "./catalogFilters";
import type {Locale} from "./locale";

export type Pair={make:string;model:string};
type Group="suv"|"city"|"ev"|"truck"|"family";
export type Model=Pair & {path:string;group:Group};
// A stable editorial directory. Search activity changes order, never the canonical URL.
const groups:[string,Group,string[]][]= [
 ["Toyota","suv",["RAV4","Highlander","4Runner","Land Cruiser"]],
 ["Toyota","city",["Camry","Corolla","Prius"]],
 ["Toyota","family",["Sienna"]],["Toyota","truck",["Tacoma"]],
 ["Honda","suv",["CR-V","Pilot","HR-V"]],["Honda","city",["Accord","Civic"]],
 ["Honda","family",["Odyssey"]],["Ford","suv",["Escape","Explorer","Bronco Sport"]],
 ["Ford","truck",["F-150"]],["Ford","city",["Fusion"]],
 ["BMW","suv",["X3","X5","X6"]],["BMW","city",["3 Series","5 Series"]],
 ["Mercedes-Benz","suv",["GLC","GLE","GLS"]],["Mercedes-Benz","city",["C-Class","E-Class"]],
 ["Tesla","ev",["Model 3","Model Y","Model S","Model X"]],
 ["Kia","suv",["Sportage","Sorento"]],["Hyundai","suv",["Tucson","Santa Fe"]],
 ["Lexus","suv",["RX","NX","GX"]],["Jeep","suv",["Grand Cherokee","Wrangler"]],
 ["Nissan","suv",["Rogue"]],["Nissan","ev",["LEAF"]],["Subaru","suv",["Forester","Outback"]],
 ["Mazda","suv",["CX-5"]],["Land Rover","suv",["Range Rover Sport"]],["Chevrolet","ev",["Bolt EV"]]
];
const slug=(s:string)=>s.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
export const pathFor=({make,model}:Pair)=>"/models/"+slug(make)+"/"+slug(model);
export const directory:Model[]=groups.flatMap(([make,group,names])=>names.map(model=>({make,model,group,path:pathFor({make,model})})));
export const modelFilters=({make,model}:Pair):CatalogFilters=>({...defaultFilters(),make,model});
export function findModel(pair:Pair) {
 return directory.find(m=>m.make.toLowerCase()===pair.make.toLowerCase() && m.model.toLowerCase()===pair.model.toLowerCase());
}
export function modelHref(pair:Pair) {
 return findModel(pair)?.path??catalogHref(modelFilters(pair));
}
export function activeModels(options:CatalogOptions|null) {
 if(!options)return [];
 const available:Model[]=[];
 for(const item of directory){
  const make=options.makes.find(m=>m.name.toLowerCase()===item.make.toLowerCase());
  const model=make?.models.find(m=>m.toLowerCase()===item.model.toLowerCase());
  if(make&&model)available.push({...item,make:make.name,model});
 }
 return available;
}
export function exactModel(filters:CatalogFilters,error:string|null) {
 if(error||!filters.make||!filters.model||catalogHref(filters)!==catalogHref(modelFilters(filters)))return undefined;
 return findModel(filters);
}
export function modelCopy(m:Pair,locale:Locale){
 const name=m.make+" "+m.model;
 return {
  ka:{title:name+" ამერიკიდან",description:"ნახე "+name+" ამერიკის აუქციონებზე. შეადარე გამოშვების წელი, გარბენი და კომპლექტაცია. მოითხოვე საქართველოში ჩამოყვანის ხარჯების დათვლა."},
  en:{title:name+" from US auctions",description:"Compare "+name+" auction listings by model year, mileage and trim. Request an itemised estimate for delivery to Georgia."},
  ru:{title:name+" из США",description:"Сравните "+name+" на аукционах США по году выпуска, пробегу и комплектации. Запросите расчёт доставки в Грузию."}
 }[locale];
}
export const tips:Record<Group,Record<Locale,string>>={
 suv:{ka:"შეადარე წამყვანი თვლები და ადგილების რაოდენობა. ერთი წლის მანქანებსაც შეიძლება განსხვავებული კომპლექტაცია ჰქონდეთ.",en:"Compare drive type and seating. Equipment may vary even within one model year.",ru:"Сравните привод и число мест. Комплектации могут отличаться даже в одном модельном году."},
 city:{ka:"ქალაქისთვის შეადარე საწვავის ტიპი და გარბენი. კომპლექტაცია VIN კოდით გადაამოწმე.",en:"For city use compare fuel type and mileage. Confirm the trim by VIN.",ru:"Для города сравните тип топлива и пробег. Уточните комплектацию по VIN."},
 ev:{ka:"შეადარე სვლის მარაგი, დამტენის პორტი და ბატარეის შემოწმების ანგარიში.",en:"Compare range, the charging port and the battery inspection report.",ru:"Сравните запас хода, разъём зарядки и отчёт о состоянии батареи."},
 truck:{ka:"შეამოწმე კაბინის ტიპი და ძარის სიგრძე. გადაამოწმე ტრანსპორტირების შეთავაზება კონკრეტულ ზომებზე.",en:"Check cab and bed size. Confirm the shipping quote for these dimensions.",ru:"Уточните тип кабины и длину кузова. Проверьте стоимость доставки для этих габаритов."},
 family:{ka:"შეამოწმე მეორე რიგის სავარძლები და საბარგულის სივრცე გაშლილი მესამე რიგით.",en:"Check the second-row seating and luggage space with the third row up.",ru:"Проверьте второй ряд и объём багажника при поднятом третьем ряде."}
};
