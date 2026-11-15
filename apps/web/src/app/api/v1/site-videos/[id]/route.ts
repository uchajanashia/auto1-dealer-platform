export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params,preview=new URL(request.url).searchParams.get("preview");if(!/^[a-f0-9-]{36}$/.test(id))return new Response(null,{status:404});
 try{const headers:Record<string,string>={};const range=request.headers.get("range");if(range)headers.Range=range;
 const response=await fetch(new URL(`/api/v1/site-videos/${id}${preview&&/^[a-f0-9]{64}$/.test(preview)?"?preview="+preview:""}`,process.env.CORE_API_URL??"http://127.0.0.1:8080"),{headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000)});
 if(!response.ok&&response.status!==416)return new Response(null,{status:response.status===404?404:503});
 const output=new Headers({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});for(const key of ["Content-Type","Content-Length","Content-Range","Accept-Ranges"])if(response.headers.has(key))output.set(key,response.headers.get(key)!);
 return new Response(response.body,{status:response.status,headers:output});
 }catch{return new Response(null,{status:503});}
}
