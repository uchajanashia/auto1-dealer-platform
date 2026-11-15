import { enquiryProxy } from "./enquiryProxy";
export async function publicFormPost(request:Request,path:"/api/v1/enquiries"|"/api/v1/subscriptions"|"/api/v1/site-statistics/visit"){
  const origin=request.headers.get("origin"),target=new URL(request.url);
  // Standalone Next may normalize request.url to localhost; Host retains the browser-facing authority.
  target.host=request.headers.get("host")??target.host;
  if(!origin||origin!==target.origin)return Response.json({code:"ACCESS_DENIED"},{status:403});
  if(!request.headers.get("content-type")?.startsWith("application/json"))return Response.json({code:"INVALID_REQUEST"},{status:415});
  const reader=request.body?.getReader();if(!reader)return Response.json({code:"INVALID_REQUEST"},{status:400});
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384){await reader.cancel();return Response.json({code:"INVALID_REQUEST"},{status:413});}chunks.push(value);}}
  catch{return Response.json({code:"INVALID_REQUEST"},{status:400});}
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  return enquiryProxy(request,path,new TextDecoder().decode(bytes));
}
