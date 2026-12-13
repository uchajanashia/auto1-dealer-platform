import Link from "next/link";
import {localizedHref,type Locale} from "../lib/locale";
import {safeImage,type Listing} from "../lib/catalog";
import {vehicleLabel} from "../lib/vehicleLabels";
import {translate} from "../lib/translations";
import {VehiclePhoto} from "./VehiclePhoto";
export type Match=Pick<Listing,"id"|"title"|"imageUrl"|"mileageKm"|"year"|"fuelType">;
export function Matches({items,locale,back}:{items:Match[];locale:Locale;back:string}){
 return <div className="match-list">{items.map(car=><Link prefetch={false} key={car.id} href={localizedHref("/details/"+encodeURIComponent(car.id)+"?returnTo="+encodeURIComponent(back),locale)}>
  <div className="match-photo"><VehiclePhoto url={safeImage(car.imageUrl)} title="" sizes="(max-width:700px) 46vw,300px"/></div>
  <strong>{car.title}</strong>
  <span>{[car.mileageKm!=null?car.mileageKm.toLocaleString("en-US")+" "+({ka:"კმ",en:"km",ru:"км"}[locale]):"",car.fuelType&&translate(vehicleLabel(car.fuelType),locale)].filter(Boolean).join(" · ")}</span>
 </Link>)}</div>;
}
