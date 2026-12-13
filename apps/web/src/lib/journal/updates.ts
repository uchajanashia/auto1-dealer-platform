import {readdir,readFile,stat} from "node:fs/promises";
import {isAbsolute,join} from "node:path";
import {originalSources,type Bulletin,type Edition} from "./stories";
import {createHash} from "node:crypto";
import marketSources from "./marketSources.json";

// n8n owns a dedicated directory. The website only reads the published JSON files.
const desks={
  "pressroom.toyota.com": {name:"Toyota USA",prefix:"toyota",path:/^\/[a-z0-9-]+\/$/},
  "newsroom.porsche.com": {name:"Porsche",prefix:"porsche",path:/^\/en\/20\d\d\/products\/[a-z0-9-]+\.html$/},
};
const pictures=["us-car-import-cost","used-ev-battery","ev-charging-georgia","ev-road-trip","us-car-auction","family-car","trim-levels","miles-to-km","vin-recalls","shipping-usa-georgia","auction-deadline","toyota-4runner-2027","electric-porsche-718"];
const text=(v:unknown,min:number,max:number):v is string=>typeof v==="string" && v.trim().length>=min && v.length<=max && !/[<>\u0000-\u001f]|https?:|www\.|\[(.*?)\]\(/i.test(v);
function edition(v:unknown,ka:boolean):Edition|null {
  if(!v||typeof v!=="object")return null;
  const {title,intro,sections}=v as Edition;
  if(!text(title,12,110)||!text(intro,45,230)||!Array.isArray(sections)||sections.length!==2)return null;
  const result:Edition={title,intro,sections:[]};
  const lines=[title,intro];
  for(const part of sections){
    if(!part||!text(part.title,4,100)||!Array.isArray(part.paragraphs)||part.paragraphs.length!==1||!text(part.paragraphs[0],80,950))return null;
    result.sections.push({title:part.title,paragraphs:[part.paragraphs[0]]});
    lines.push(part.title,part.paragraphs[0]);
  }
  return lines.every(s=>ka?/[ა-ჰ]/u.test(s):/[a-z]/i.test(s)&&!/[ა-ჰ]/u.test(s))?result:null;
}
export function parseBulletin(data:unknown,now=Date.now()):Bulletin|null {
  if(!data||typeof data!=="object")return null;
  const row=data as Record<string,unknown>;
  if(row.verified!==true||typeof row.url!=="string"||typeof row.published!=="string"||typeof row.released!=="string")return null;
  let url:URL;
  try{url=new URL(row.url);}catch{return null;}
  const market=marketSources.find(d=>new URL(d.index).hostname===url.hostname && new RegExp("^(?:"+d.path+")$").test(url.pathname));
  const desk=market?{name:market.name,prefix:market.id,path:new RegExp("^(?:"+market.path+")$")}:desks[url.hostname as keyof typeof desks];
  if(!desk||url.protocol!=="https:"||url.href!=="https://"+url.hostname+url.pathname||
    url.href!==row.url||!desk.path.test(url.pathname)||originalSources.includes(row.url))return null;
  const tail=url.pathname.split("/").filter(Boolean).pop()!.replace(/\.html$/,"");
  const slug="news-"+desk.prefix+"-"+(market?tail.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,76).replace(/-+$/,"")+"-"+createHash("sha256").update(row.url).digest("hex").slice(0,12):tail);
  if(row.slug!==slug||slug.length>160||typeof row.photo!=="string"||!pictures.includes(row.photo))return null;
  const published=Date.parse(row.published),released=Date.parse(row.released);
  if(!Number.isFinite(published)||!Number.isFinite(released)||published>now||released>published||published-released>7*86400000)return null;
  const ka=edition(row.ka,true),en=edition(row.en,false);
  if(!ka||!en)return null;
  const topic=["checks","electric","auction","choice","import","news"].find(k=>k===row.topic) as Bulletin["topic"];
  if(market&&(!topic||row.checked!==row.released))return null;
  if(/[$€£₾¥₹]|\b(?:USD|GEL|EUR|GBP|dollars?|MSRP)\b|დოლარ|\d\s*ლარ/i.test(JSON.stringify([ka,en])))return null;
  return {slug,photo:row.photo,published:new Date(published).toISOString(),source:[desk.name,url.href],ka,en,topic};
}

let snapshot:{dir:string;expires:number;stories:Promise<Bulletin[]>}|undefined;
export async function readBulletins():Promise<Bulletin[]>{
  const dir=process.env.AUTO1_JOURNAL_DIR;
  if(!dir||!isAbsolute(dir))return [];
  if(snapshot?.dir===dir && snapshot.expires>Date.now())return snapshot.stories;
  const stories=readDirectory(dir);
  snapshot={dir,expires:Date.now()+30000,stories};
  return stories;
}
async function readDirectory(dir:string):Promise<Bulletin[]>{
  const result:Bulletin[]=[];
  try{
    const files=(await readdir(dir,{withFileTypes:true})).filter(f=>f.isFile()&&/^news-[a-z0-9-]{1,155}\.json$/.test(f.name));
    for(let i=0;i<files.length;i+=12){
      await Promise.all(files.slice(i,i+12).map(async file=>{
        try{
          const path=join(dir,file.name);
          if((await stat(path)).size>32000)return;
          const story=parseBulletin(JSON.parse(await readFile(path,"utf8")));
          if(story && story.slug+".json"===file.name)result.push(story);
        }catch{/* A partial write will be retried on the next refresh. */}
      }));
    }
  }catch{console.warn("Journal volume unavailable. Serving built-in articles.");}
  return result.sort((a,b)=>b.published.localeCompare(a.published)||a.slug.localeCompare(b.slug));
}
