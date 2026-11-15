export async function enquiryProxy(request:Request,path:"/api/v1/auth/csrf"|"/api/v1/enquiries"|"/api/v1/subscriptions"|"/api/v1/site-statistics"|"/api/v1/site-statistics/visit",body?:string){
  try{
    const headers:Record<string,string>={};const cookie=request.headers.get("cookie");if(cookie)headers.Cookie=cookie;
    if(body!==undefined){headers["Content-Type"]="application/json";headers["X-CSRF-TOKEN"]=request.headers.get("X-CSRF-TOKEN")??"";}
    if(path==="/api/v1/site-statistics/visit")headers["User-Agent"]=request.headers.get("User-Agent")??"";
    const result=await fetch(new URL(path,process.env.CORE_API_URL??"http://127.0.0.1:8080"),{method:body===undefined?"GET":"POST",headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
    const output=new Headers({"Content-Type":"application/json","Cache-Control":"no-store"});
    for(const cookie of result.headers.getSetCookie())output.append("Set-Cookie",cookie);
    const retry=result.headers.get("Retry-After");if(retry)output.set("Retry-After",retry);
    return new Response(result.body,{status:result.status,headers:output});
  }catch{return Response.json({code:"UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}});}
}
