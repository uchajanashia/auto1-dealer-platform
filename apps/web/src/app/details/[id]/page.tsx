import {siteUrl} from "../../../lib/seo";
import {getLocale} from "../../../lib/requestLocale";
import {localizedHref,type Locale} from "../../../lib/locale";
import {translate} from "../../../lib/translations";
import {LocalizedContent} from "../../../components/LocalizedContent";
import {localizedMetadata} from "../../../lib/localizedMetadata";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getListing, safeImage } from "../../../lib/catalog";
import type { ListingDetail } from "../../../lib/catalog";
import type { Metadata } from "next";
import { cache } from "react";
import {SaveVehicle} from "../../../components/Saved";
import { VehicleGallery } from "../../../components/VehicleGallery";
import { VehicleIcon, type VehicleIconName } from "../../../components/VehicleIcon";
import { electricRangeLabel, isElectricFuel, mileageLabel, vehicleLabel } from "../../../lib/vehicleLabels";
import { safeCatalogReturn } from "../../../lib/catalogFilters";
import {getCompanyContent} from "../../../lib/siteContent";
import { EnquiryForm } from "../../../components/EnquiryForm";
import { AuctionCountdown } from "../../../components/AuctionCountdown";
import "./vehicle-detail.css";
export const dynamic="force-dynamic";
const load=cache(getListing);
type Props={params:Promise<{id:string}>;searchParams:Promise<{returnTo?:string|string[]}>};
function seoDescription(car:ListingDetail,locale:Locale="ka"){
  const facts = [
    vehicleIdentity(car),
    car.mileageKm != null && `${translate("გარბენი", locale)}: ${translate(mileageLabel(car.mileageKm), locale)}`,
    car.fuelType && translate(vehicleLabel(car.fuelType), locale),
    car.transmission && translate(vehicleLabel(car.transmission), locale),
    car.location && `${translate("მდებარეობა", locale)}: ${car.location}`,
  ].filter(Boolean).join(" · ");
  return facts;
}
function vehicleIdentity(car: ListingDetail) {
  if (!car.make?.trim() && !car.model?.trim()) return car.title.trim();
  return [car.year, car.make?.trim(), car.model?.trim()].filter(Boolean).join(" ");
}
function seoTitle(car: ListingDetail) {
  const identity = vehicleIdentity(car);
  const vin = car.specifications?.vin?.trim() || car.title.trim();
  return /^[A-HJ-NPR-Z0-9]{17}$/i.test(vin) && !identity.toLowerCase().includes(vin.toLowerCase())
    ? `${identity} · VIN ${vin}`
    : identity;
}
function vehicleStructuredData(car:ListingDetail,id:string,locale:Locale){
  const url=siteUrl+localizedHref(`/details/${encodeURIComponent(id)}`,locale);
  const images=[...new Set([car.imageUrl,...(car.imageUrls??[])].map(safeImage).filter((value):value is string=>Boolean(value)))].map(image=>new URL(image,siteUrl).href);
  const vehicle:Record<string,unknown>={"@type":"Vehicle",name:car.title,url,description:seoDescription(car,locale)};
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
  return {"@context":"https://schema.org","@graph":[vehicle,{"@type":"BreadcrumbList",itemListElement:[
    {"@type":"ListItem",position:1,name:translate("მთავარი",locale),item:siteUrl+localizedHref("/",locale)},
    {"@type":"ListItem",position:2,name:translate("ავტომობილები",locale),item:siteUrl+localizedHref("/search",locale)},
    {"@type":"ListItem",position:3,name:car.title,item:url},
  ]}]};
}
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const locale=await getLocale();const id=(await params).id;const result=await load(id);
  if(result.kind!=="found")return localizedMetadata({title:"ავტომობილი",robots:{index:false,follow:false}});
  const title=seoTitle(result.item),description=seoDescription(result.item,locale),images=[...new Set([result.item.imageUrl,...(result.item.imageUrls??[])].map(safeImage).filter((value):value is string=>Boolean(value)))];
  return localizedMetadata({title,description,robots:result.item.status==="archived"?{index:false,follow:true}:undefined,alternates:{canonical:`/details/${encodeURIComponent(id)}`},openGraph:{type:"website",title,description,images:images.length?images:undefined},twitter:{card:"summary_large_image",title,description,images:images.length?images:undefined}})
}

type Fact = { label: string; value: string | number | null | undefined; icon?: VehicleIconName };

function availableFacts(facts: Fact[]) {
  return facts.filter(({ value }) => typeof value === "number" || (typeof value === "string" && value.trim() && value.trim().toLowerCase() !== "not specified"));
}

export default async function DetailPage({params,searchParams}:Props){
  const locale=await getLocale();const result=await load((await params).id);
  const back=safeCatalogReturn((await searchParams).returnTo);
  if(result.kind==="missing")notFound();
  if(result.kind==="unavailable")return <LocalizedContent>{<section className="container catalog"><h1>ავტომობილის მონაცემები დროებით მიუწვდომელია</h1><p>გთხოვთ, მოგვიანებით სცადოთ.</p><Link href={back}>← ძიების შედეგებზე დაბრუნება</Link></section>}</LocalizedContent>;
  if(result.kind!=="found")return null;
  const car = result.item;
  const { company, companyLinks } = await getCompanyContent();
  const spec = car.specifications;
  const electric = isElectricFuel(car.fuelType);
  const battery = spec?.electric;
  const archived = car.status === "archived";
  const countdown = !archived && car.auctionEndTime && car.serverTime ? <AuctionCountdown auctionEndTime={car.auctionEndTime}
    auctionState={car.auctionState} auctionWaitingUntil={car.auctionWaitingUntil} serverTime={car.serverTime} locale={locale}/> : null;

  const displacement = spec?.engineDisplacement?.trim();
  const engine = displacement && /^\d+(?:[.,]\d+)?$/.test(displacement)
    ? `${displacement} ${locale === "en" ? "L" : locale === "ru" ? "л" : "ლ"}`
    : displacement || spec?.engine;
  const drive = car.driveType || spec?.driveType;
  const facts = availableFacts([
    ...(electric ? [
      { label: "სვლის მარაგი", value: battery?.rangeKm == null ? null : electricRangeLabel(battery), icon: "bolt" },
      { label: "ბატარეის ტევადობა", value: battery?.batteryKwh == null ? null : `${battery.batteryKwh} kWh`, icon: "battery" },
      { label: "დამუხტვის კონექტორი", value: battery?.connectors?.join(", "), icon: "plug" },
    ] as Fact[] : [{ label: "ძრავი", value: engine, icon: "engine" } as const]),
    { label: "გარბენი", value: car.mileageKm == null ? null : mileageLabel(car.mileageKm), icon: "mileage" },
    { label: "საწვავი", value: electric ? null : car.fuelType && vehicleLabel(car.fuelType), icon: "fuel" },
    { label: "კოლოფი", value: electric ? null : car.transmission && vehicleLabel(car.transmission), icon: "gear" },
    { label: "წამყვანი", value: drive && vehicleLabel(drive), icon: "drive" },
    { label: "წელი", value: car.year, icon: "year" },
    { label: "მდებარეობა", value: car.location, icon: "location" },
  ]);
  const otherFacts = availableFacts([
    { label: "მდგომარეობა", value: spec?.condition },
    { label: "მანქანის ფერი", value: spec?.exteriorColor },
    { label: "სალონის ფერი", value: spec?.interiorColor },
    { label: "VIN", value: spec?.vin },
    { label: "ცილინდრები", value: electric ? null : spec?.cylinders },
    { label: "კარები", value: spec?.doors },
    { label: "მდგომარეობის შეფასება", value: spec?.conditionGrade },
    { label: "ძრავის ტიპი", value: !electric && engine !== spec?.engine ? spec?.engine : null },
  ]);
  const features = [...new Set((spec?.features ?? []).map(feature => feature.trim()).filter(Boolean))];
  const images = [...new Set([car.imageUrl, ...(car.imageUrls ?? [])].map(safeImage).filter((image): image is string => Boolean(image)))];
  const vehicleUrl = siteUrl + localizedHref(`/details/${encodeURIComponent(car.id)}`, locale);
  const whatsappUrl = new URL(companyLinks.whatsapp);
  whatsappUrl.searchParams.set("text", `${translate("გთხოვთ, მომწეროთ ამ ავტომობილის ფასი", locale)}: ${car.title}\n${vehicleUrl}`);
  const structuredData = vehicleStructuredData(car, car.id, locale);
  const related = new URLSearchParams();
  if (car.make) related.set("make", car.make);
  if (car.model) related.set("model", car.model);

  return <LocalizedContent><article className={"container vehicle-detail vehicle-detail-page"+(electric?" is-electric":"")}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
    <Link className="back-link vehicle-detail-back" href={back}><VehicleIcon name="left" />ძიების შედეგებზე დაბრუნება</Link>
    <header className="vehicle-detail-heading">
      <h1>{car.title}</h1>
      {!archived&&<SaveVehicle id={car.id} title={vehicleIdentity(car)}/>}
      {archived && <p className="vehicle-detail-archived">არქივშია</p>}
    </header>

    <div className="vehicle-detail-grid">
      <VehicleGallery key={car.id} images={images} videoUrl={car.videoUrl} title={car.title} />
      <div className="vehicle-detail-summary">
        {(facts.length > 0 || otherFacts.length > 0 || countdown) && <section aria-labelledby="vehicle-specs-heading">
          <h2 id="vehicle-specs-heading">ტექნიკური მონაცემები</h2>
          {(facts.length > 0 || countdown) && <dl className="vehicle-detail-specs">{facts.map(({ label, value, icon }) => <div key={label}>
            <dt>{icon && <span className="vehicle-detail-spec-icon"><VehicleIcon name={icon} /></span>}{label}</dt>
            <dd>{value}</dd>
          </div>)}{countdown}</dl>}
          {otherFacts.length > 0 && <dl className="vehicle-detail-more-specs">{otherFacts.map(({ label, value }) => <div key={label}>
            <dt>{label}</dt><dd>{value}</dd>
          </div>)}</dl>}
        </section>}
        {!archived && <section className="vehicle-contact" aria-labelledby="request-price">
          <h2 id="request-price">მოითხოვე ფასი</h2>
          <div className="vehicle-detail-actions">
            <a className="button" href={company.phoneHref}>დარეკე</a>
            <a className="button button-outline" href={whatsappUrl.href} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>
          </div>
        </section>}
      </div>
    </div>

    {features.length > 0 && <section className="vehicle-detail-equipment" aria-labelledby="vehicle-equipment-heading">
      <h2 id="vehicle-equipment-heading">კომპლექტაცია</h2>
      <ul>{features.map(feature => <li key={feature}>
        <span className="vehicle-equipment-check"><VehicleIcon name="check" /></span>{feature}
      </li>)}</ul>
    </section>}

    <div className="vehicle-detail-options">
      {car.description?.trim() && <details className="vehicle-detail-disclosure">
        <summary>ავტომობილის შესახებ<VehicleIcon name="plus" /></summary><p>{car.description}</p>
      </details>}
      {!archived && <details className="vehicle-detail-disclosure">
        <summary>ზარის მოთხოვნა<VehicleIcon name="plus" /></summary><EnquiryForm listingId={car.id} listingTitle={car.title} />
      </details>}
      {related.size > 0 && <Link className="vehicle-detail-related" href={`${electric?"/electric":"/search"}?${related}`}>მსგავსი ავტომობილები<VehicleIcon name="right" /></Link>}
    </div>
  </article></LocalizedContent>;
}
