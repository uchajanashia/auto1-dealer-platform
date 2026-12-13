import type {ElectricSpecifications,PriceType,VehicleSpecifications,VehiclePricing} from "./vehiclePricing";
import type {AuctionTiming} from "./auctionClock";
export type Listing = { matchedVin?:string; id: string; title: string; price: string | null; currency: string | null; imageUrl: string | null; status: "published";
  make?:string;model?:string;year?:number|null;mileageKm?:number|null;fuelType?:string;transmission?:string;location?:string;driveType?:string|null;videoUrl?:string|null;priceType?:PriceType;electric?:ElectricSpecifications|null } & AuctionTiming;
export type Catalog = { items: Listing[]; total: number; page:number; size:number };
export type CatalogOptions={makes:{name:string;models:string[]}[];currencies:string[];fuelTypes:string[];driveTypes:string[];transmissions:string[];locations:string[];sources:string[];truncated:boolean};
export type ListingDetail = Omit<Listing,"status"> & {status:"published"|"archived";
  make: string; model: string; year: number | null; mileageKm: number | null;
  fuelType: string; transmission: string; location: string; description: string;imageUrls?:string[];specifications?:VehicleSpecifications|null;pricing?:VehiclePricing|null;updatedAt?:string;auctionStartTime?:string|null;
};
export const safeImage = (value: string | null) => {
  if(value&&/^\/api\/v1\/media\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value))return value;
  if(!value)return null;try{const url=new URL(value);return ["https:","http:"].includes(url.protocol)&&url.hostname&&!url.username&&!url.password?value:null;}catch{return null;}
};
// The server bounds admission plus query work to9s; allow10s so a valid cold query is not reported as unavailable.
export async function getListing(id: string): Promise<{kind:"found";item:ListingDetail}|{kind:"missing"|"unavailable"}> {
  try {
    const response = await fetch(new URL("/api/v1/catalog/" + encodeURIComponent(id), process.env.CORE_API_URL ?? "http://127.0.0.1:8080"), {cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(response.status===404)return {kind:"missing"};
    if(!response.ok)return {kind:"unavailable"};
    const item: ListingDetail = await response.json();
    if(!item || !["published","archived"].includes(item.status) || typeof item.id!=="string" || typeof item.title!=="string")return {kind:"unavailable"};
    return {kind:"found",item};
  } catch {return {kind:"unavailable"};}
}
export async function getCatalog(filters:CatalogFilters=defaultFilters(),electric=false): Promise<Catalog | null> {
  try {
    const response = await fetch(new URL("/api/v1/catalog?"+catalogApiQuery(filters,electric), process.env.CORE_API_URL ?? "http://127.0.0.1:8080"), { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("items" in result) || !Array.isArray(result.items) || !("total" in result) || !Number.isInteger(result.total) || Number(result.total) < 0) return null;
    if(!("page" in result)||result.page!==Number(filters.page)-1||!("size" in result)||result.size!==24||result.items.length>24)return null;
    const valid = result.items.every((item: unknown) => {
      if (!item || typeof item !== "object") return false;
      const v = item as Record<string, unknown>;
      return typeof v.id === "string" && typeof v.title === "string" && v.status === "published" && (v.price === null || typeof v.price === "string") && (v.currency === null || typeof v.currency === "string") && (v.imageUrl === null || typeof v.imageUrl === "string");
    });
    return valid ? result as Catalog : null;
  } catch { return null; }
}
import { catalogApiQuery, CatalogFilters, defaultFilters } from "./catalogFilters";
export async function getCatalogOptions(electric=false):Promise<CatalogOptions|null>{
  try{
    const response=await fetch(new URL("/api/v1/catalog/filter-options"+(electric?"?electric=true":""),process.env.CORE_API_URL??"http://127.0.0.1:8080"),{cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(!response.ok)return null;const value=await response.json();
    if(!value||!Array.isArray(value.makes)||value.makes.length>5000||typeof value.truncated!=="boolean")return null;
    if(!value.makes.every((make:CatalogOptions["makes"][number])=>make&&typeof make.name==="string"&&Array.isArray(make.models)&&make.models.every(model=>typeof model==="string")))return null;
    for(const key of ["currencies","fuelTypes","transmissions","locations","sources"])if(!Array.isArray(value[key])||value[key].length>(key==="locations"?5000:200)||!value[key].every((item:unknown)=>typeof item==="string"))return null;
    if(value.driveTypes===undefined)value.driveTypes=[];
    if(!Array.isArray(value.driveTypes)||value.driveTypes.length>200||!value.driveTypes.every((item:unknown)=>typeof item==="string"))return null;
    return value as CatalogOptions;
  }catch{return null;}
}
