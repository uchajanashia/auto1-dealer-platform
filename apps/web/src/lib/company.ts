// Verified against https://auto1.ge/contact/ on 2026-11-07. Public business details only.
export const company={name:"AUTO1",phone:"+995 500 110 111",phoneHref:"tel:+995500110111",email:"contact@auto1.ge",address:"თბილისი, ნინო რამიშვილის 33",weekdayHours:"ორშაბათი–პარასკევი · 08:00–20:00",weekendHours:"შაბათი–კვირა · 10:00–18:00",source:"https://auto1.ge/contact/"};
export const companyLinks={facebook:"https://www.facebook.com/groups/5119954648027838",whatsapp:"https://wa.me/995500110111",map:"https://www.google.com/maps/search/?api=1&query=41.71220204585798,44.76655649987755",mapEmbed:"https://www.google.com/maps/embed?pb=!1m10!1m8!1m3!1d263.2545630868521!2d44.76655649987755!3d41.71220204585798!3m2!1i1024!2i768!4f13.1!5e0!3m2!1ska!2sge!4v1732968382353!5m2!1ska!2sge"};
export function companyFromValues(values:Record<string,string>){
  const phone=values["company.phone"]??company.phone,validPhone=/^\+?[0-9 ()-]{7,40}$/.test(phone)&&phone.replace(/\D/g,"").length<=15;
  const email=values["company.email"]??company.email;
  const safeLink=(value:string|undefined,fallback:string,hosts:string[])=>{try{const url=new URL(value??fallback);return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&hosts.includes(url.hostname)?url.href:fallback;}catch{return fallback;}};
  let latitude=Number(values["company.latitude"]??41.71220204585798),longitude=Number(values["company.longitude"]??44.76655649987755);
  if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180){latitude=41.71220204585798;longitude=44.76655649987755;}
  const coordinates=latitude+","+longitude;
  return {company:{...company,phone:validPhone?phone:company.phone,phoneHref:validPhone?"tel:"+phone.replace(/[^+\d]/g,""):company.phoneHref,email:/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)?email:company.email,address:values["company.address"]??company.address,weekdayHours:values["company.weekdayHours"]??company.weekdayHours,weekendHours:values["company.weekendHours"]??company.weekendHours},companyLinks:{facebook:safeLink(values["company.facebook"],companyLinks.facebook,["facebook.com","www.facebook.com"]),whatsapp:safeLink(values["company.whatsapp"],companyLinks.whatsapp,["wa.me"]),map:"https://www.google.com/maps/search/?api=1&query="+coordinates,mapEmbed:"https://maps.google.com/maps?q="+coordinates+"&z=16&output=embed"}};
}
