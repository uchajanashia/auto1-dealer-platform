type Attribution={channel:string;source:string;medium:string;campaign?:string};
type Stored={visitor:string;first:Attribution;firstLandingPath?:string;lastNonDirect?:{at:number;value:Attribution};session:{id:string;at:number;landingPath:string;attribution:Attribution}};
export const consentKey="auto1-analytics-consent-v2";
const stateKey="auto1-interest-v2";
const sessionLife=30*60*1000,attributionLife=30*24*60*60*1000;
export const consentEvent="auto1-analytics-consent";
let csrfRequest:Promise<{headerName:string;token:string}>|null=null;
export function browserCsrf(){
 if(!csrfRequest)csrfRequest=fetch("/api/v1/auth/csrf",{credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(5000)}).then(async response=>{
  if(!response.ok)throw new Error("CSRF unavailable");const value=await response.json();if(typeof value.headerName!=="string"||typeof value.token!=="string")throw new Error("Invalid CSRF response");return value;
 }).finally(()=>{csrfRequest=null;});
 return csrfRequest;
}
export function analyticsConsent():"granted"|"denied"|null {try{const value=localStorage.getItem(consentKey);if(!value&&localStorage.getItem("auto1-analytics-consent-v1")==="denied")return "denied";return value==="granted"||value==="denied"?value:null;}catch{return null;}}
export function setAnalyticsConsent(value:"granted"|"denied") {try{localStorage.setItem(consentKey,value);localStorage.removeItem("auto1-analytics-v1");localStorage.removeItem("auto1-analytics-consent-v1");if(value==="denied"){localStorage.removeItem(stateKey);localStorage.removeItem("auto1-recent-searches-v1");localStorage.removeItem("auto1-daily-visitor");}}catch{}window.dispatchEvent(new Event(consentEvent));}
export function analyticsPath(value:string){return value.length<=220&&/^\/(?:[A-Za-z0-9_-]+\/?)*$/.test(value)&&!/(?:^|\/)(?:api|admin|crm|team|calculator|internal|preview)(?:\/|$)/i.test(value)?value:"/";}
export function identifier(value:string|null){return value&&/^[A-Za-z0-9_.-]{1,80}$/.test(value)?value:undefined;}
export function searchFilterNames(query:Pick<URLSearchParams,"get">){
 const categories:Record<string,string>={make:"make",model:"model",yearMin:"year",yearMax:"year",priceMin:"price",priceMax:"price",currency:"currency",mileageMax:"mileage",fuelType:"fuel",transmission:"transmission",driveType:"drivetrain",location:"location",hasVideo:"video"};
 return [...new Set(Object.entries(categories).filter(([key])=>Boolean(query.get(key)?.trim())).map(([,category])=>category))];
}
export function resultCountAttribute(value:unknown){return Number.isSafeInteger(value)&&Number(value)>=0&&Number(value)<=10_000_000?{resultCount:Number(value)}:{};}
export function validAttribution(value:unknown):value is Attribution{
 if(!value||typeof value!=="object")return false;const v=value as Record<string,unknown>;
 return Object.keys(v).every(key=>["channel","source","medium","campaign"].includes(key))&&
  ["channel","source","medium"].every(key=>typeof v[key]==="string"&&identifier(v[key] as string)===v[key])&&
  (v.campaign===undefined||(typeof v.campaign==="string"&&identifier(v.campaign)===v.campaign));
}
export function classifyAttribution(url:URL,referrer:string):Attribution{
 const source=identifier(url.searchParams.get("utm_source")),medium=identifier(url.searchParams.get("utm_medium")),campaign=identifier(url.searchParams.get("utm_campaign"));
 if(source||medium||campaign)return {channel:medium&&/^(cpc|ppc|paid|paid_social)$/i.test(medium)?"paid":medium==="email"?"email":"campaign",source:source??"campaign",medium:medium??"campaign",...(campaign?{campaign}:{})};
 try{const ref=new URL(referrer);if(ref.hostname===url.hostname)return {channel:"direct",source:"direct",medium:"none"};const host=ref.hostname.replace(/^www\./,"");if(/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yandex\.[a-z.]+)$/.test(host))return {channel:"organic",source:host.startsWith("google.")?"google":host.startsWith("yandex.")?"yandex":host.split(".")[0],medium:"organic"};return {channel:"referral",source:identifier(host)??"referral",medium:"referral"};}catch{return {channel:"direct",source:"direct",medium:"none"};}
}
export function analyticsContext(){
 if(typeof window==="undefined"||analyticsConsent()!=="granted"||navigator.webdriver||navigator.doNotTrack==="1"||new URLSearchParams(location.search).has("_preview"))return undefined;
 try{
  const now=Date.now(),path=analyticsPath(location.pathname);let saved:Stored|null=JSON.parse(localStorage.getItem(stateKey)||"null");
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if(!saved||!uuid.test(saved.visitor)||!validAttribution(saved.first)||!saved.session||!uuid.test(saved.session.id)||!Number.isFinite(saved.session.at)||
    !validAttribution(saved.session.attribution)||typeof saved.session.landingPath!=="string"||analyticsPath(saved.session.landingPath)!==saved.session.landingPath||
    (saved.firstLandingPath!==undefined&&(typeof saved.firstLandingPath!=="string"||analyticsPath(saved.firstLandingPath)!==saved.firstLandingPath))||
    (saved.lastNonDirect&&(!Number.isFinite(saved.lastNonDirect.at)||saved.lastNonDirect.at>now||!validAttribution(saved.lastNonDirect.value))))saved=null;
  const current=classifyAttribution(new URL(location.href),document.referrer);
  const fresh=!saved||now-saved.session.at>sessionLife||now<saved.session.at;
  if(!saved)saved={visitor:crypto.randomUUID(),first:current,firstLandingPath:path,session:{id:crypto.randomUUID(),at:now,landingPath:path,attribution:current}};
  if(fresh){if(current.channel!=="direct")saved.lastNonDirect={at:now,value:current};const last=saved.lastNonDirect&&now-saved.lastNonDirect.at<attributionLife?saved.lastNonDirect.value:null;saved.session={id:crypto.randomUUID(),at:now,landingPath:path,attribution:current.channel==="direct"&&last?last:current};}
  saved.session.at=now;localStorage.setItem(stateKey,JSON.stringify(saved));
  return {consentState:"GRANTED" as const,visitorReference:saved.visitor,sessionReference:saved.session.id,attributes:{detail:{version:"2"},...saved.session.attribution,path,landingPath:saved.session.landingPath,firstChannel:saved.first.channel,firstSource:saved.first.source,firstMedium:saved.first.medium,...(saved.first.campaign?{firstCampaign:saved.first.campaign}:{}),...(saved.firstLandingPath?{firstLandingPath:saved.firstLandingPath}:{}),device:innerWidth<768?"mobile":"desktop"}};
 }catch{return undefined;}
}
export async function recordBrowserEvent(eventType:"page_view"|"catalog_search"|"vehicle_view"|"contact_click"|"visible_time"|"form_start"|"page_click",extra:{viewPath?:string;detail?:Record<string,string>;listingReference?:string;contactChannel?:string;searchFilters?:string[];resultCount?:number}={}){
 const context=analyticsContext();if(!context)return;
 const event={...context,eventId:crypto.randomUUID(),eventType,occurredAt:new Date().toISOString(),listingReference:extra.listingReference??null,leadReference:null,attributes:{...context.attributes,...(extra.viewPath?{path:analyticsPath(extra.viewPath)}:{}),detail:{version:"2",...extra.detail},...(extra.contactChannel?{contactChannel:extra.contactChannel}:{}),...(eventType==="catalog_search"&&extra.searchFilters?{searchFilters:extra.searchFilters,...resultCountAttribute(extra.resultCount)}:{})}};
 try{const csrf=await browserCsrf();if(analyticsConsent()!=="granted")return;await fetch("/api/v1/analytics/events",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json",[csrf.headerName]:csrf.token},body:JSON.stringify(event),keepalive:true,signal:AbortSignal.timeout(8000)});}catch{/* Analytics failures must never block browsing or a lead. */}
}

// Only structured catalog fields cross the boundary. Never send keyword text or VIN.
const criteria:Record<string,string>={
  "make": "(?!.*[0-9]{7})(?!.*[A-Za-z0-9]{17})[A-Za-zა-ჰА-Яа-я0-9 .,/()+_-]{1,64}",
  "model": "(?!.*[0-9]{7})(?!.*[A-Za-z0-9]{17})[A-Za-zა-ჰА-Яа-я0-9 .,/()+_-]{1,64}",
  "fuelType": "(?!.*[0-9]{7})(?!.*[A-Za-z0-9]{17})[A-Za-zა-ჰА-Яа-я0-9 .,/()+_-]{1,64}",
  "driveType": "(?!.*[0-9]{7})(?!.*[A-Za-z0-9]{17})[A-Za-zა-ჰА-Яа-я0-9 .,/()+_-]{1,64}",
  "transmission": "(?!.*[0-9]{7})(?!.*[A-Za-z0-9]{17})[A-Za-zა-ჰА-Яа-я0-9 .,/()+_-]{1,64}",
  "location": "(?!.*[0-9]{7})(?!.*[A-Za-z0-9]{17})[A-Za-zა-ჰА-Яа-я0-9 .,/()+_-]{1,64}",
  "source": "(?!.*[0-9]{7})(?!.*[A-Za-z0-9]{17})[A-Za-zა-ჰА-Яа-я0-9 .,/()+_-]{1,64}",
  "priceMin": "[0-9]{1,12}([.][0-9]{1,2})?",
  "priceMax": "[0-9]{1,12}([.][0-9]{1,2})?",
  "yearMin": "[0-9]{4}",
  "yearMax": "[0-9]{4}",
  "rangeMin": "[0-9]{1,7}([.][0-9]{1,2})?",
  "batteryMin": "[0-9]{1,7}([.][0-9]{1,2})?",
  "mileageMax": "[0-9]{1,7}([.][0-9]{1,2})?",
  "currency": "[A-Z]{3}",
  "hasVideo": "true|false"
};
export function searchDetail(filters:Record<string,string>){
 const detail:Record<string,string>={};
 for(const [key,pattern] of Object.entries(criteria)){
  const value=filters[key]?.trim();
  if(value && new RegExp("^("+pattern+")$").test(value))detail[key]=value;
 }
 if(filters.q?.trim())detail.keyword="used";
 return detail;
}
