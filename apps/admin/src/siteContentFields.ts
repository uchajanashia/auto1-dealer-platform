export type SiteField={key:string;label:string;kind:string;maxLength:number};
export function siteFieldError(field:SiteField,raw:string):string{
 const v=raw.trim();if(v.length>field.maxLength)return 'ტექსტი ზედმეტად გრძელია.';
 if(/[<>]/.test(v))return 'HTML ნიშნები არ გამოიყენოთ.';
 if(['image','video'].includes(field.kind)){
  if(!v)return '';
  const media=field.kind==='image'?'media':'site-videos';
  if(new RegExp(`^/api/v1/${media}/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`).test(v))return '';
  if(/^\/assets\/[A-Za-z0-9_./-]+$/.test(v)&&!v.includes('..'))return '';
  try{const url=new URL(v);if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)throw Error();if(field.kind==='video'&&!/\.(mp4|webm)$/i.test(url.pathname))return 'მიუთითეთ MP4 ან WebM ვიდეოს პირდაპირი ბმული.';return '';}catch{return 'ატვირთეთ ფაილი ან მიუთითეთ HTTPS ბმული.';}
 }
 if(!v)return 'ველი შეავსეთ.';
 if(field.kind==='boolean'&&!['true','false'].includes(v))return 'აირჩიეთ ჩვენება ან დამალვა.';
 if(field.kind==='email'&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v))return 'ელფოსტა გადაამოწმეთ.';
 if(field.kind==='phone'&&(!/^\+?[0-9 ()-]{7,40}$/.test(v)||v.replace(/\D/g,'').length<7||v.replace(/\D/g,'').length>15))return 'ტელეფონის ნომერი გადაამოწმეთ.';
 if(['latitude','longitude'].includes(field.kind)&&(!/^-?\d{1,3}(\.\d{1,16})?$/.test(v)||Math.abs(Number(v))>(field.kind==='latitude'?90:180)))return 'რუკის კოორდინატი გადაამოწმეთ.';
 if(['facebook','whatsapp'].includes(field.kind)){try{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)throw Error();if(field.kind==='facebook'&&!['facebook.com','www.facebook.com'].includes(u.hostname))throw Error();if(field.kind==='whatsapp'&&(u.hostname!=='wa.me'||!/^\/[0-9]{7,15}$/.test(u.pathname)||u.search))throw Error();}catch{return 'სოციალური ქსელის ბმული გადაამოწმეთ.';}}
 return '';
}
export function localSiteMediaURL(value:string,adminOrigin:string,siteOrigin:string):string{
 try{const u=new URL(value);if([new URL(adminOrigin).origin,new URL(siteOrigin).origin].includes(u.origin)&&!u.search&&!u.hash&&/^\/api\/v1\/(media|site-videos)\/[a-f0-9-]{36}$/.test(u.pathname))return u.pathname;}catch{}return value;
}
