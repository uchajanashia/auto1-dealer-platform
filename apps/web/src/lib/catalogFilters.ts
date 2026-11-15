export const filterKeys=["q","make","model","yearMin","yearMax","priceMin","priceMax","currency","mileageMax","fuelType","driveType","transmission","location","source","hasVideo","sort","page"] as const;
export type CatalogFilters=Record<(typeof filterKeys)[number],string>;
export type SearchParams=Record<string,string|string[]|undefined>;
export const defaultFilters=():CatalogFilters=>Object.fromEntries(filterKeys.map(key=>[key,key==="page"?"1":key==="sort"?"newest":""])) as CatalogFilters;
export const sortOptions={newest:"ახლად დამატებული",priceAsc:"ფასი — ზრდადობით",priceDesc:"ფასი — კლებადობით",yearDesc:"წელი — ახლებიდან",mileageAsc:"გარბენი — ზრდადობით"};
export const sourceLabels:Record<string,string>={manual:"დილერის მანქანები",manheim:"აუქციონი",copart:"Copart",iaa:"IAA"};
export function filterError(filters:CatalogFilters):string|null{
  for(const [key,max] of [["q",120],["make",80],["model",80],["fuelType",40],["driveType",40],["transmission",40],["location",120]] as const)
    if(filters[key].length>max)return "ძიების ტექსტი ზედმეტად გრძელია. შეამცირეთ შევსებული ველი.";
  if(!/^[1-9]\d{0,5}$/.test(filters.page)||Number(filters.page)>100001)return "გვერდის ნომერი არასწორია. ძიება თავიდან გაუშვით.";
  for(const key of ["yearMin","yearMax"] as const)if(filters[key]&&(!/^\d{4}$/.test(filters[key])||Number(filters[key])<1900||Number(filters[key])>2100))return "წელი შეიყვანეთ 1900-დან 2100-მდე.";
  if(filters.yearMin&&filters.yearMax&&Number(filters.yearMin)>Number(filters.yearMax))return "საწყისი წელი ბოლო წელზე მეტი ვერ იქნება.";
  for(const key of ["priceMin","priceMax"] as const)if(filters[key]&&!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(filters[key]))return "ფასი მიუთითეთ არაუარყოფითი რიცხვით, მაქსიმუმ ორი ათწილადით.";
  if(filters.priceMin&&filters.priceMax&&Number(filters.priceMin)>Number(filters.priceMax))return "საწყისი ფასი ბოლო ფასზე მეტი ვერ იქნება.";
  if(filters.currency&&!/^[A-Z]{3}$/.test(filters.currency))return "აირჩიეთ სწორი ვალუტა.";
  if(!Object.hasOwn(sortOptions,filters.sort)||filters.source&&!Object.hasOwn(sourceLabels,filters.source))return "დალაგება ან წყაროს ფილტრი არასწორია.";
  if(filters.hasVideo&&!['true','false'].includes(filters.hasVideo))return "ვიდეოს ფილტრი არასწორია.";
  if(!filters.currency&&(filters.priceMin||filters.priceMax||filters.sort==="priceAsc"||filters.sort==="priceDesc"))return "ფასით ძიებისა და დალაგებისთვის აირჩიეთ ვალუტა.";
  if(filters.mileageMax&&(!/^\d{1,10}$/.test(filters.mileageMax)||Number(filters.mileageMax)>2147483647))return "გარბენი შეიყვანეთ მთელი არაუარყოფითი რიცხვით, კილომეტრებში.";
  return null;
}
export function parseFilters(params:SearchParams):{filters:CatalogFilters;error:string|null}{
  const filters=defaultFilters();let duplicate=false;
  // Auction providers are internal; legacy public source parameters are ignored.
  for(const key of filterKeys){if(key==="source")continue;const value=params[key];if(Array.isArray(value))duplicate=true;const single=Array.isArray(value)?value[0]:value;if(single?.trim())filters[key]=single.trim();}
  return {filters,error:duplicate?"ძიების ბმულში ერთი ფილტრი რამდენჯერმეა მითითებული. გადაამოწმეთ და ხელახლა გაუშვით ძიება.":filterError(filters)};
}
export function catalogHref(filters:CatalogFilters,page=Number(filters.page)):string{
  const query=new URLSearchParams();
  for(const key of filterKeys)if(key!=="page"&&filters[key]&&!(key==="sort"&&filters[key]==="newest"))query.set(key,filters[key]);
  if(page>1)query.set("page",String(page));return "/search"+(query.size?"?"+query:"");
}
export function catalogApiQuery(filters:CatalogFilters):string{
  const query=new URLSearchParams();for(const key of filterKeys)if(key!=="page"&&filters[key])query.set(key,filters[key]);
  query.set("page",String(Number(filters.page)-1));query.set("size","24");return query.toString();
}
export function pageNumbers(page:number,totalPages:number):(number|"gap")[]{
  const pages=new Set([1,totalPages]);for(let at=Math.max(1,page-2);at<=Math.min(totalPages,page+2);at++)pages.add(at);
  const result:(number|"gap")[]=[];let previous=0;
  for(const at of [...pages].filter(value=>value>0).sort((a,b)=>a-b)){if(previous&&at-previous>1)result.push("gap");result.push(at);previous=at;}return result;
}
export function safeCatalogReturn(value:unknown):string{
  if(typeof value!=="string"||value.length>3000)return "/search";
  try{const url=new URL(value,"https://auto1.invalid");if(url.origin!=="https://auto1.invalid"||url.pathname!=="/search")return "/search";
    const params:SearchParams={};for(const key of filterKeys){const values=url.searchParams.getAll(key);if(values.length)params[key]=values.length===1?values[0]:values;}
    const parsed=parseFilters(params);return parsed.error?"/search":catalogHref(parsed.filters);
  }catch{return "/search";}
}
