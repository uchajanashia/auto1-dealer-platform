import { enquiryProxy } from "./enquiryProxy";
export async function publicFormPost(request:Request,path:"/api/v1/enquiries"|"/api/v1/subscriptions"|"/api/v1/site-statistics/visit"|"/api/v1/analytics/events"){
  const origin=request.headers.get("origin"),target=new URL(request.url);
  // Assigning URL.host alone retains the standalone server's port when Host omits it.
  const host = (request.headers.get("host") ?? target.host).toLowerCase();
  const configuredOrigins = [process.env.AUTO1_PUBLIC_SITE_URL, process.env.AUTO1_STAGING_SITE_URL].filter(Boolean);
  try {
    const allowedOrigins = configuredOrigins.length
      ? configuredOrigins.map(value => new URL(value!))
      : [new URL(target.protocol + "//" + host)];
    if (!allowedOrigins.some(url => url.host === host && url.origin === origin)) {
      return Response.json({code:"ACCESS_DENIED"},{status:403});
    }
  } catch {
    return Response.json({code:"UNAVAILABLE"},{status:503});
  }
  if(!request.headers.get("content-type")?.startsWith("application/json"))return Response.json({code:"INVALID_REQUEST"},{status:415});
  const reader=request.body?.getReader();if(!reader)return Response.json({code:"INVALID_REQUEST"},{status:400});
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384){await reader.cancel();return Response.json({code:"INVALID_REQUEST"},{status:413});}chunks.push(value);}}
  catch{return Response.json({code:"INVALID_REQUEST"},{status:400});}
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  return enquiryProxy(request,path,new TextDecoder().decode(bytes));
}
