import {priceTypeLabel} from "../lib/vehiclePricing";
import Link from "next/link";
import { getCatalog, getCatalogOptions, Listing, safeImage } from "../lib/catalog";
import { CatalogFilters as Filters, catalogHref, defaultFilters, filterKeys, pageNumbers, sourceLabels } from "../lib/catalogFilters";
import { CatalogFilters } from "./CatalogFilters";
import { CatalogSort } from "./CatalogSort";
import { VehicleMedia } from "./VehicleMedia";
import { mileageLabel, priceLabel, vehicleLabel } from "../lib/vehicleLabels";

function AppliedFilters({filters}:{filters:Filters}){
  const labels:Record<string,string>={q:"ძიება",make:"მარკა",model:"მოდელი",yearMin:"წელი დან",yearMax:"წელი მდე",priceMin:"ფასი დან",priceMax:"ფასი მდე",currency:"ვალუტა",mileageMax:"გარბენი მაქს.",fuelType:"საწვავი",driveType:"წამყვანი",transmission:"კოლოფი",location:"მდებარეობა",source:"წყარო",hasVideo:"ვიდეო"};
  const active=filterKeys.filter(key=>key!=="page"&&key!=="sort"&&filters[key]&&!(key==="hasVideo"&&filters[key]==="false")&&!(key==="yearMax"&&filters.yearMin)&&!(key==="priceMax"&&filters.priceMin)&&!(key==="currency"&&(filters.priceMin||filters.priceMax)));
  return active.length>0?<div className="applied-filters" aria-label="გამოყენებული ფილტრები">{active.map(key=>{
    const next={...filters,[key]:"",page:"1"};if(key==="make")next.model="";if(key==="currency"){next.priceMin="";next.priceMax="";if(next.sort.startsWith("price"))next.sort="newest";}
    let label=labels[key],value=filters[key];
    if(key==="hasVideo")value="მხოლოდ ვიდეოთი";
    if(["fuelType","driveType","transmission"].includes(key))value=vehicleLabel(value);
    if(key==="source")value=sourceLabels[value]??value;
    if(key==="yearMin"&&filters.yearMax){label="წელი";value=filters.yearMin===filters.yearMax?filters.yearMin:filters.yearMin+"–"+filters.yearMax;next.yearMax="";}
    if(key==="priceMin"||key==="priceMax"){label="ბიუჯეტი";value=(filters.priceMin&&filters.priceMax?filters.priceMin+"–"+filters.priceMax:filters.priceMin?filters.priceMin+"-დან":filters.priceMax+"-მდე")+" "+filters.currency;next.priceMin="";next.priceMax="";}
    return <Link key={key} href={catalogHref(next)} prefetch={false} aria-label={label+" — "+value+": ფილტრის მოხსნა"}>{key==="hasVideo"?value:label+": "+value}<span aria-hidden="true">×</span></Link>;
  })}<Link href="/search" className="clear-filters" prefetch={false}>ყველას გასუფთავება</Link></div>:null;
}
function CompactSpec({value,drive=false}:{value:string|null|undefined;drive?:boolean}){
  const clean=value?.trim(),missing=!clean||clean.toLowerCase()==="not specified";
  const full=missing?"არ არის მითითებული":vehicleLabel(clean);
  const code=clean?.toUpperCase();
  const text=missing?"—":drive&&code&&["AWD","FWD","RWD","4WD","2WD"].includes(code)?code:full;
  return <dd title={full} aria-label={full}>{text}</dd>;
}
function VehicleCard({item,returnTo,priority=false,sizes}:{item:Listing;returnTo:string;priority?:boolean;sizes:string}){
  const href="/details/"+encodeURIComponent(item.id)+"?returnTo="+encodeURIComponent(returnTo);
  const priceKnown=item.price!==null&&Boolean(item.currency),priceKind=priceTypeLabel(item.priceType);
  const cautionPrice=!item.priceType||["CURRENT_BID","ESTIMATE","UNKNOWN"].includes(item.priceType);
  const overlay=<div className="listing-photo-overlay">
    <div className="listing-overline"><span>{item.year??"წელი უცნობია"}</span><span title={item.location||"მდებარეობა უცნობია"}>{item.location||"მდებარეობა უცნობია"}</span></div>
    <div className="listing-photo-summary"><h3 className="listing-title"><Link href={href} prefetch={false} title={item.title}>{item.title}</Link></h3><p className={"listing-price"+(!priceKnown?" is-price-unknown":"")}>{priceLabel(item.price,item.currency)}</p></div>
  </div>;
  return <article className="listing is-compact">
    <VehicleMedia imageUrl={safeImage(item.imageUrl)} videoUrl={item.videoUrl} title={item.title} href={href} priority={priority} sizes={sizes} overlay={overlay}/>
    <div className="listing-content">{item.price!==null&&<p className={"listing-price-type"+(cautionPrice?" is-price-caution":"")} title={priceKind}>{priceKind}</p>}
      <dl className="listing-specs"><div><dt>გარბენი</dt><dd title={mileageLabel(item.mileageKm)} aria-label={mileageLabel(item.mileageKm)}>{item.mileageKm==null?"—":mileageLabel(item.mileageKm)}</dd></div><div><dt>საწვავი</dt><CompactSpec value={item.fuelType}/></div><div><dt>კოლოფი</dt><CompactSpec value={item.transmission}/></div><div><dt>წამყვანი</dt><CompactSpec value={item.driveType} drive/></div></dl>
    </div>
  </article>;
}
export async function CatalogSection({filters=defaultFilters(),error=null,search=false}:{filters?:Filters;error?:string|null;search?:boolean}={}){
  const [catalog,options]=await Promise.all([error?Promise.resolve(null):getCatalog(filters),search?getCatalogOptions():Promise.resolve(null)]);
  const page=Number(filters.page),pages=catalog?Math.ceil(catalog.total/catalog.size):0,returnTo=catalogHref(filters);
  const cardImageSizes=search?"(max-width: 339px) 100vw, (max-width: 600px) 50vw, (max-width: 820px) 33vw, (max-width: 1239px) 25vw, (max-width: 1344px) 18vw, 226px":"(max-width: 339px) 100vw, (max-width: 600px) 50vw, (max-width: 820px) 33vw, (max-width: 1020px) 25vw, (max-width: 1239px) 33vw, 310px";
  const results=<div className="catalog-results">
    <div className="results-toolbar"><div><h2 id="catalog-heading">{search?"ავტომობილები":"მოძებნე ახალი ავტომობილები"}</h2><p role="status">{error?"გადაამოწმე ძიების პირობები":catalog?catalog.total.toLocaleString("en-US")+" ავტომობილი":"კატალოგი დროებით მიუწვდომელია"}</p></div>{search&&!error&&<CatalogSort key={returnTo} filters={filters}/>}</div>
    {search&&<AppliedFilters filters={filters}/>}
    {error?null:!catalog?<div className="empty" role="status"><h3>კატალოგი დროებით ვერ ჩაიტვირთა</h3><p>შენი ძიების პირობები შენარჩუნებულია.</p><a className="text-link" href={returnTo}>ხელახლა ნახვა →</a></div>
      :catalog.items.length===0?<div className="empty" role="status"><span className="empty-mark" aria-hidden="true">⌕</span><h3>{catalog.total>0?"ამ გვერდზე ავტომობილები არ არის":search?"ამ პირობებით ავტომობილი ვერ მოიძებნა":"ახალ შეთავაზებებს მალე ნახავ"}</h3><p>{catalog.total>0?"დაბრუნდი პირველ გვერდზე იგივე პირობებით.":search?"სცადე უფრო ფართო წელი ან ბიუჯეტი.":"გადახედე კატალოგს ან გაიარე კონსულტაცია ჩვენს გუნდთან."}</p><Link className="button secondary" href={catalog.total>0?catalogHref(filters,1):"/search"} prefetch={false}>{catalog.total>0?"პირველ გვერდზე დაბრუნება":"ფილტრების გასუფთავება"}</Link></div>
      :<div className={"listing-grid"+(!search&&catalog.items.length===1?" is-single":"")}>{(search?catalog.items:catalog.items.slice(0,4)).map((item,index)=><VehicleCard key={item.id} item={item} returnTo={returnTo} priority={search&&index===0} sizes={cardImageSizes}/>)}</div>}
    {!error&&catalog&&catalog.items.length>0&&(search?<div className="catalog-pagination"><p>{(catalog.page*catalog.size+1).toLocaleString("en-US")}–{(catalog.page*catalog.size+catalog.items.length).toLocaleString("en-US")} / {catalog.total.toLocaleString("en-US")}</p><nav aria-label="კატალოგის გვერდები">
      {page>1&&<Link href={catalogHref(filters,page-1)} prefetch={false} aria-label="წინა გვერდი">←</Link>}{pageNumbers(page,pages).map((value,index)=>value==="gap"?<span key={"gap"+index} aria-hidden="true">…</span>:value===page?<span key={value} aria-current="page" aria-label={"გვერდი "+value}>{value}</span>:<Link key={value} href={catalogHref(filters,value)} prefetch={false} aria-label={"გვერდი "+value}>{value}</Link>)}{page<pages&&<Link href={catalogHref(filters,page+1)} prefetch={false} aria-label="შემდეგი გვერდი">→</Link>}
    </nav></div>:<div className="catalog-more"><Link className="button secondary" href="/search">ყველა ავტომობილი <span aria-hidden="true">↗</span></Link></div>)}
  </div>;
  return search?<section className="container catalog search-catalog" aria-labelledby="catalog-heading"><CatalogFilters initial={filters} options={options} initialError={error}/>{results}</section>:<section className="container catalog home-catalog" aria-labelledby="catalog-heading">{results}</section>;
}
