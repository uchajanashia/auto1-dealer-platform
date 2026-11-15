export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params,size=new URL(request.url).searchParams.get("size")??"full",preview=new URL(request.url).searchParams.get("preview");
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)||!["full","thumb"].includes(size))return new Response(null,{status:404});
  try{
    // Public photos only: never forward browser sessions to the media service.
    const response=await fetch(new URL(`/api/v1/media/${id}?size=${size}${preview&&/^[a-f0-9]{64}$/.test(preview)?"&preview="+preview:""}`,process.env.CORE_API_URL??"http://127.0.0.1:8080"),{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
    if(!response.ok)return new Response(null,{status:response.status===404?404:503,headers:{"Cache-Control":"no-store"}});
    if(response.headers.get("Content-Type")!=="image/jpeg")return new Response(null,{status:503});
    return new Response(response.body,{headers:{"Content-Type":"image/jpeg","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  }catch{return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});}
}
