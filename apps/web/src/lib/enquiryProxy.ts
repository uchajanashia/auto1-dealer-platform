import {visitorGeo} from "./visitorGeo";
import {isIP} from "node:net";
export async function enquiryProxy(request:Request,path:"/api/v1/auth/csrf"|"/api/v1/enquiries"|"/api/v1/subscriptions"|"/api/v1/site-statistics"|"/api/v1/site-statistics/visit"|"/api/v1/analytics/events",body?:string){
  try{
    const headers:Record<string,string>={};const cookie=request.headers.get("cookie");if(cookie)headers.Cookie=cookie;
    if(body!==undefined){headers["Content-Type"]="application/json";headers["X-CSRF-TOKEN"]=request.headers.get("X-CSRF-TOKEN")??"";}
    if(path==="/api/v1/site-statistics/visit"||path==="/api/v1/analytics/events"||path==="/api/v1/enquiries")headers["User-Agent"]=request.headers.get("User-Agent")??"";
    if(request.headers.get("DNT")==="1")headers.DNT="1";
    // Deployment must keep Next behind the trusted edge, which replaces incoming XFF.
    // The private gateway may append its peer; only validated IPs cross into Core.
    const forwarded=request.headers.get("X-Forwarded-For");
    if(forwarded&&forwarded.length<=512){const chain=forwarded.split(",").map(value=>value.trim());if(chain.length<=16&&chain.every(value=>isIP(value)>0))headers["X-Forwarded-For"]=chain[0];}
    if(path==="/api/v1/analytics/events"&&body){
      const event=JSON.parse(body), detail=event?.attributes?.detail;
      if(detail && typeof detail==="object"){
        delete detail.country;delete detail.city;
        if(event.eventType==="page_view"&&event.consentState==="GRANTED"&&headers.DNT!=="1"&&process.env.AUTO1_CITY_MMDB){
          Object.assign(detail,await visitorGeo(headers["X-Forwarded-For"]||""));
        }
        // Opt in only behind an edge that overwrites both headers.
        if(!process.env.AUTO1_CITY_MMDB&&process.env.AUTO1_TRUST_GEO_HEADERS==="true" && event.eventType==="page_view"){
          const country=request.headers.get("X-Auto1-Country")||"",city=request.headers.get("X-Auto1-City")||"";
          if(/^[A-Z]{2}$/.test(country))detail.country=country;
          if(/^[A-Za-zა-ჰА-Яа-я .-]{1,64}$/.test(city))detail.city=city;
        }
        body=JSON.stringify(event);
      }
    }
    const result=await fetch(new URL(path,process.env.CORE_API_URL??"http://127.0.0.1:8080"),{method:body===undefined?"GET":"POST",headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
    const output=new Headers({"Content-Type":"application/json","Cache-Control":"no-store"});
    for(const cookie of result.headers.getSetCookie())output.append("Set-Cookie",cookie);
    const retry=result.headers.get("Retry-After");if(retry)output.set("Retry-After",retry);
    return new Response(result.body,{status:result.status,headers:output});
  }catch{return Response.json({code:"UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}});}
}
