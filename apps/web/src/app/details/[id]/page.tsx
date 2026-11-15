import Link from "next/link";
import { notFound } from "next/navigation";
import { getListing, safeImage } from "../../../lib/catalog";
import type { ListingDetail } from "../../../lib/catalog";
import type { Metadata } from "next";
import { cache } from "react";
import { VehicleGallery } from "../../../components/VehicleGallery";
import { mileageLabel, priceLabel, vehicleLabel } from "../../../lib/vehicleLabels";
import { safeCatalogReturn } from "../../../lib/catalogFilters";
import {getCompanyContent} from "../../../lib/siteContent";
import {VehicleCostCalculator} from "../../../components/VehicleCostCalculator";
import {priceTypeLabel} from "../../../lib/vehiclePricing";
import {ServiceDescription} from "../../../components/CompanyContent";
import { EnquiryForm } from "../../../components/EnquiryForm";
export const dynamic="force-dynamic";
const load=cache(getListing);
type Props={params:Promise<{id:string}>;searchParams:Promise<{returnTo?:string|string[]}>};
function seoDescription(car:ListingDetail){
  const facts=[car.year&&`გამოშვების წელი ${car.year}`,car.make,car.model,car.specifications?.condition&&`მდგომარეობა: ${car.specifications.condition}`,car.fuelType&&`საწვავი: ${vehicleLabel(car.fuelType)}`,car.transmission&&`გადაცემათა კოლოფი: ${vehicleLabel(car.transmission)}`,car.mileageKm!=null&&`გარბენი: ${mileageLabel(car.mileageKm)}`,car.location&&`მდებარეობა: ${car.location}`].filter(Boolean).join(" · ");
  const text=[car.description?.trim(),facts].filter(Boolean).join(" — ")||car.title;
  return text.length>160?text.slice(0,157).replace(/\s+\S*$/u,"").trimEnd()+"…":text;
}
function seoTitle(car:ListingDetail){
  const identity=[car.year,car.make,car.model].filter(Boolean).join(" ").trim();
  const vin=car.specifications?.vin?.trim();
  const titleIsVin=!!car.title.trim()&&(/^[A-HJ-NPR-Z0-9]{17}$/i.test(car.title.trim())||car.title.trim()===vin);
  return identity&&!titleIsVin?identity:car.title;
}
function vehicleStructuredData(car:ListingDetail,id:string){
  const url=`https://auto1.ge/details/${encodeURIComponent(id)}`;
  const images=[...new Set([car.imageUrl,...(car.imageUrls??[])].map(safeImage).filter((value):value is string=>Boolean(value)))].map(image=>new URL(image,"https://auto1.ge").href);
  const vehicle:Record<string,unknown>={"@type":"Vehicle",name:car.title,url,description:seoDescription(car)};
  if(car.make)vehicle.brand={"@type":"Brand",name:car.make};
  if(car.model)vehicle.model=car.model;
  if(car.year)vehicle.vehicleModelDate=String(car.year);
  if(car.mileageKm!=null)vehicle.mileageFromOdometer={"@type":"QuantitativeValue",value:car.mileageKm,unitCode:"KMT"};
  if(car.fuelType)vehicle.fuelType=car.fuelType;
  if(car.transmission)vehicle.vehicleTransmission=car.transmission;
  if(car.driveType)vehicle.driveWheelConfiguration=car.driveType;
  if(car.specifications?.exteriorColor)vehicle.color=car.specifications.exteriorColor;
  if(car.specifications?.vin)vehicle.vehicleIdentificationNumber=car.specifications.vin;
  if(images.length)vehicle.image=images;
  if(["FIXED","BUY_NOW"].includes(car.priceType??"")&&car.price&&/^\d{1,12}(?:\.\d{1,2})?$/.test(car.price)&&/^[A-Z]{3}$/.test(car.currency??"")){
    vehicle.offers={"@type":"Offer",url,price:car.price,priceCurrency:car.currency};
  }
  return {"@context":"https://schema.org","@graph":[vehicle,{"@type":"BreadcrumbList",itemListElement:[
    {"@type":"ListItem",position:1,name:"მთავარი",item:"https://auto1.ge/"},
    {"@type":"ListItem",position:2,name:"ავტომობილები",item:"https://auto1.ge/search"},
    {"@type":"ListItem",position:3,name:car.title,item:url},
  ]}]};
}
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const id=(await params).id;const result=await load(id);
  if(result.kind!=="found")return {title:"ავტომობილი | AUTO1",robots:{index:false,follow:false}};
  const title=seoTitle(result.item),description=seoDescription(result.item),images=[...new Set([result.item.imageUrl,...(result.item.imageUrls??[])].map(safeImage).filter((value):value is string=>Boolean(value)))];
  return {title,description,alternates:{canonical:`/details/${encodeURIComponent(id)}`},openGraph:{type:"website",title,description,images:images.length?images:undefined},twitter:{card:"summary_large_image",title,description,images:images.length?images:undefined}}
}
export default async function DetailPage({params,searchParams}:Props){
  const result=await load((await params).id);
  const back=safeCatalogReturn((await searchParams).returnTo);
  if(result.kind==="missing")notFound();
  if(result.kind==="unavailable")return <section className="container catalog"><h1>ავტომობილის მონაცემები დროებით მიუწვდომელია</h1><p>გთხოვთ, მოგვიანებით სცადოთ.</p><Link href={back}>← ძიების შედეგებზე დაბრუნება</Link></section>;
  if(result.kind!=="found")return null;
  const car=result.item;const {company,companyLinks}=await getCompanyContent();const spec=car.specifications;
  const updated=car.updatedAt&&!Number.isNaN(Date.parse(car.updatedAt))?new Intl.DateTimeFormat("ka-GE",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Tbilisi"}).format(new Date(car.updatedAt)):null;
  const fields=[["მარკა",car.make],["მოდელი",car.model],["გამოშვების წელი",car.year],["გარბენი",mileageLabel(car.mileageKm)],["საწვავის ტიპი",vehicleLabel(car.fuelType)],["გადაცემათა კოლოფი",vehicleLabel(car.transmission)],["წამყვანი თვლები",vehicleLabel(car.driveType)],["მდებარეობა",car.location],["VIN",spec?.vin],["ძრავი",spec?.engine],["ძრავის მოცულობა",spec?.engineDisplacement],["ცილინდრები",spec?.cylinders],["კარები",spec?.doors],["მანქანის ფერი",spec?.exteriorColor],["სალონის ფერი",spec?.interiorColor],["მდგომარეობის შეფასება",spec?.conditionGrade]];
  const vehicleUrl=`https://auto1.ge/details/${encodeURIComponent(car.id)}`;
  const whatsappText=[`გამარჯობა, მაინტერესებს ეს ავტომობილი: ${car.title}`,`წელი: ${car.year??"არ არის მითითებული"} · მარკა: ${car.make} · მოდელი: ${car.model}`,`საიტზე ნაჩვენები ფასი: ${priceLabel(car.price,car.currency)} (${priceTypeLabel(car.priceType)})`,`AUTO1 განცხადება: ${vehicleUrl}`].filter(Boolean).join("\n");
  const whatsappUrl=new URL(companyLinks.whatsapp);whatsappUrl.searchParams.set("text",whatsappText);
  const structuredData=vehicleStructuredData(car,car.id);
  return <section className="container vehicle-detail"><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(structuredData).replace(/</g,"\\u003c")}}/><Link className="back-link" href={back}>← ძიების შედეგებზე დაბრუნება</Link>
    <div className="vehicle-heading"><div><span className="eyebrow">AUTO1 · ავტომობილი</span><h1>{car.title}</h1></div><p className="vehicle-price">{priceLabel(car.price,car.currency)}<span className="vehicle-price-kind">{priceTypeLabel(car.priceType)}</span></p></div>{updated&&<p className="vehicle-updated">ბოლო განახლება: {updated} · თბილისის დროით</p>}
    <div className="vehicle-layout"><div><VehicleGallery key={car.id} images={[...new Set([car.imageUrl,...(car.imageUrls??[])].map(safeImage).filter((value):value is string=>Boolean(value)))]} videoUrl={car.videoUrl} title={car.title}/>
      {spec?.condition&&<section className="vehicle-specification"><h2>მდგომარეობა</h2><p>{spec.condition}</p></section>}{Boolean(spec?.features?.length)&&<section className="vehicle-specification"><h2>კომპლექტაცია</h2><ul className="vehicle-equipment">{spec!.features!.map(feature=><li key={feature}>{feature}</li>)}</ul></section>}
      <VehicleCostCalculator key={`${car.id}:${car.updatedAt??''}`} price={car.price} currency={car.currency} pricing={car.pricing} priceType={car.priceType}/>
      {car.description&&<section className="vehicle-description"><h2>ავტომობილის შესახებ</h2><p>{car.description}</p></section>}<div className="vehicle-company-description"><p className="eyebrow">AUTO1-ის მომსახურება</p><ServiceDescription compact/></div></div>
      <div><dl className="vehicle-facts">{fields.map(([label,value])=><div key={String(label)}><dt>{label}</dt><dd>{value==null||value===""?"არ არის მითითებული":value}</dd></div>)}</dl><section className="vehicle-enquiry"><h2>გაინტერესებს ეს ავტომობილი?</h2><p>ფასისა და სხვა დეტალების დასაზუსტებლად დაგვიკავშირდი.</p><a className="button" href={company.phoneHref}>დარეკე · {company.phone}</a><a className="text-link" href={whatsappUrl.href} target="_blank" rel="noopener noreferrer">ამ მანქანის შესახებ მოგვწერე WhatsApp-ში ↗</a><Link className="text-link" href="/contact">სხვა საკონტაქტო გზები →</Link></section><EnquiryForm listingId={car.id} listingTitle={car.title}/></div>
    </div><div className="detail-contact-strip"><p>{company.address}</p><a className="text-link" href={companyLinks.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a><Link className="text-link" href={`/search?make=${encodeURIComponent(car.make)}&model=${encodeURIComponent(car.model)}`}>მსგავსი ავტომობილები ↗</Link></div>
  </section>;
}
