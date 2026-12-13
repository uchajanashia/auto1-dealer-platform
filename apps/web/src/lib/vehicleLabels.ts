const names:Record<string,string>={gasoline:"ბენზინი",petrol:"ბენზინი",diesel:"დიზელი",hybrid:"ჰიბრიდი",electric:"ელექტრო",ev:"ელექტრო",phev:"დატენვადი ჰიბრიდი",'plug-in hybrid':"დატენვადი ჰიბრიდი",automatic:"ავტომატური",manual:"მექანიკური",cvt:"ვარიატორი",awd:"ოთხივე (AWD)",'4wd':"ოთხივე (4WD)",fwd:"წინა (FWD)",rwd:"უკანა (RWD)"};
export const vehicleLabel=(value:string|null|undefined)=>value?names[value.toLowerCase()]??value:"არ არის მითითებული";
export const mileageLabel=(value:number|null|undefined)=>value===null||value===undefined?"გარბენი უცნობია":value.toLocaleString("en-US")+" კმ";
export const priceLabel=(price:string|null,currency:string|null)=>price!==null&&currency?new Intl.NumberFormat("en-US",{minimumFractionDigits:Number(price)%1?2:0,maximumFractionDigits:2}).format(Number(price))+" "+currency:"ფასი დაზუსტდება";
export function safeVideo(value:string|null|undefined):string|null{
  if(!value)return null;try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&url.hostname&&!url.username&&!url.password&&/\.(mp4|webm)$/i.test(url.pathname)?value:null;}catch{return null;}
}
import type { ElectricSpecifications } from "./vehiclePricing";

const electricFuels = new Set(["electric","electricity","ev","bev","battery electric","battery electric vehicle","electric (bev)","all electric","ელექტრო","ელექტროენერგია"]);
export function isElectricFuel(value:string|null|undefined){return electricFuels.has(value?.trim().toLowerCase()??"");}

export function electricRangeLabel(specifications:ElectricSpecifications|null|undefined){
  if(specifications?.rangeKm==null)return "უცნობია";
  const source=specifications.rangeSource;
  return `≈${specifications.rangeKm} კმ${source&&source!=="OTHER"?" · "+(source==="MANHEIM"?"Manheim":source):""}`;
}
