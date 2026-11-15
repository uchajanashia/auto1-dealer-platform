export type VehicleSpecifications={vin:string|null;engine:string|null;engineDisplacement:string|null;exteriorColor:string|null;interiorColor:string|null;condition:string|null;conditionGrade:string|null;cylinders:number|null;doors:number|null;driveType:string|null;features:string[]};
export type VehiclePricing={sourcePrice:string|null;currency:string|null;markupFixed:string|null;markupPercent:string|null;inlandTransport:string|null;oceanTransport:string|null;insurance:string|null;customs:string|null;otherFees:string|null;confirmed:boolean;route:string|null;notes:string|null};
export type TransportTariff={id:string;route:string;component:"INLAND"|"OCEAN";amount:string;currency:"USD"|"EUR"|"GEL";sourceNote:string;active:boolean;revision:number;updatedBy:string|null;updatedAt:string};
export type PriceType="UNKNOWN"|"FIXED"|"BUY_NOW"|"CURRENT_BID"|"ESTIMATE";
export type User = { username: string; role: "OWNER" | "ADMIN" | "MANAGER" | "ANALYST" };
export type Status = "DRAFT" | "PUBLISHED" | "HIDDEN" | "DELETED";
export type ListingInput = { title: string; make: string; model: string; year: number | null; price: string | null; currency: string | null; mileageKm: number | null; fuelType: string; transmission: string; location: string; description: string; imageUrl: string | null;driveType?:string|null;videoUrl?:string|null;imageUrls?:string[];specifications?:VehicleSpecifications|null;pricing?:VehiclePricing|null;priceType?:PriceType };
export type Listing = ListingInput & { id: string; status: Status; revision: number;updatedAt?:string };
export type ListingPage = {items: Listing[]; total: number; page: number; size: number};
export type BulkResult = {results:{id:string;success:boolean;code:string|null;publicListingId?:string|null}[];succeeded:number;failed:number};
export const bulkSummary=(result:BulkResult)=>`შესრულდა: ${result.succeeded}. ვერ შესრულდა: ${result.failed}.`;
export const bulkFailure=(code:string|null)=>code==="REVISION_CONFLICT"?"მონაცემები შეიცვალა — განაახლეთ და ხელახლა მონიშნეთ":code==="ALREADY_LINKED"?"უკვე დაკავშირებულია საიტის განცხადებასთან":code==="SOURCE_EXCLUDED"?"მანქანა მარაგიდან ამოღებულია":code==="NOT_FOUND"?"მანქანა ვერ მოიძებნა":code==="INVALID_TRANSITION"?"მოქმედება ამ სტატუსისთვის დაუშვებელია":"მოქმედება ვერ შესრულდა; გადაამოწმეთ მანქანის მდგომარეობა";
export class ApiError extends Error {
  constructor(public status: number, public code?: string) {
    super(status === 409 ? "ჩანაწერი სხვამ შეცვალა. განაახლეთ მონაცემები და ხელახლა სცადეთ."
      : status === 401 ? "სესია დასრულდა. გთხოვთ, ხელახლა შეხვიდეთ."
      : status === 403 ? "ამ მოქმედების უფლება არ გაქვთ ან უსაფრთხოების სესია განახლდა. სცადეთ ხელახლა."
      : status === 429 ? "ძალიან ბევრი მცდელობაა. დაელოდეთ და ხელახლა სცადეთ."
      : status === 400 ? "მონაცემები არასწორია. გადაამოწმეთ შევსებული ველები."
      : status === 404 ? "ჩანაწერი ვერ მოიძებნა." : "სერვისთან კავშირი ვერ დამყარდა. სცადეთ ხელახლა.");
  }
}
async function response<T>(result: Response): Promise<T> {
  if (!result.ok) {
    let code: string | undefined;
    try { const body = await result.json(); code = typeof body.code === "string" ? body.code : undefined; } catch {}
    throw new ApiError(result.status, code);
  }
  return result.status === 204 ? undefined as T : result.json();
}
export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  return response<T>(await fetch(path, {credentials: "same-origin", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000), cache: "no-store"}));
}
export async function mutate<T>(path: string, method: string, body?: unknown, timeoutMs=15000, signal?:AbortSignal): Promise<T> {
  // Never persist a CSRF token; fetch after every session transition and before every write.
  const csrf = await get<{headerName: string; token: string}>("/api/v1/auth/csrf",signal);
  const headers: Record<string, string> = { [csrf.headerName]: csrf.token };
  let payload: string | URLSearchParams | FormData | undefined;
  if(body instanceof FormData){payload=body;}
  else if (body instanceof URLSearchParams) { headers["Content-Type"] = "application/x-www-form-urlencoded"; payload = body; }
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  return response<T>(await fetch(path, {method, body: payload, headers, credentials: "same-origin", signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)}));
}
export const message = (error: unknown) => error instanceof ApiError ? error.message : "სერვისთან კავშირი ვერ დამყარდა. სცადეთ ხელახლა.";
export const statuses: Record<Status, string> = {DRAFT:"მონახაზი",PUBLISHED:"გამოქვეყნებული",HIDDEN:"დამალული",DELETED:"წაშლილი"};

