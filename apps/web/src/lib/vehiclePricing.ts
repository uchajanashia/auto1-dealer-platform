export type PriceType="UNKNOWN"|"FIXED"|"BUY_NOW"|"CURRENT_BID"|"ESTIMATE";
export type ElectricSpecifications={rangeKm?:number|null;batteryKwh?:number|null;rangeSource?:"EPA"|"WLTP"|"MANHEIM"|"OTHER"|null;connectors?:string[]};
export type VehicleSpecifications={vin?:string|null;engine?:string|null;engineDisplacement?:string|null;exteriorColor?:string|null;interiorColor?:string|null;condition?:string|null;conditionGrade?:string|null;cylinders?:number|null;doors?:number|null;driveType?:string|null;features?:string[];electric?:ElectricSpecifications|null};
export type VehiclePricing={sourcePrice:string|null;currency:string|null;markupFixed:string|null;markupPercent:string|null;inlandTransport:string|null;oceanTransport:string|null;insurance:string|null;customs:string|null;otherFees:string|null;confirmed:boolean;route:string|null;notes:string|null};
export const costFields=[['sourcePrice','ავტომობილის ღირებულება'],['markupFixed','მომსახურების დანამატი'],['markupPercent','დამატებით, %'],['inlandTransport','შიდა ტრანსპორტირება'],['oceanTransport','საზღვაო ტრანსპორტირება'],['insurance','დაზღვევა'],['customs','განბაჟება / გადასახადები'],['otherFees','სხვა ხარჯები']] as const;
export type CostKey=typeof costFields[number][0];
export type CostValues=Record<CostKey,string>;
function cents(value:string){if(!/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(value))return null;const [whole,fraction='']=value.split('.');return BigInt(whole)*BigInt(100)+BigInt(fraction.padEnd(2,'0'));}
export function decimal(value:bigint){return `${value/BigInt(100)}.${String(value%BigInt(100)).padStart(2,'0')}`;}
export function calculateCosts(values:CostValues){
  const parsed=Object.fromEntries(costFields.map(([key])=>[key,values[key]===''?null:cents(values[key])])) as Record<CostKey,bigint|null>;
  const invalid=costFields.some(([key])=>values[key]!==''&&parsed[key]===null)||(parsed.markupPercent!==null&&parsed.markupPercent>BigInt(10000));
  if(invalid)return {error:true,subtotal:null,total:null,markup:null,missing:[] as string[]};
  const missing=costFields.filter(([key])=>key!=='markupFixed'&&key!=='markupPercent'&&parsed[key]===null).map(([,label])=>String(label));
  if(parsed.markupFixed===null&&parsed.markupPercent===null)missing.push('მომსახურების დანამატი');
  if(parsed.sourcePrice===null)return {error:false,subtotal:null,total:null,markup:null,missing};
  // Percent is stored in hundredths; round the resulting currency cents half-up.
  const markup=(parsed.markupFixed??BigInt(0))+(parsed.sourcePrice*(parsed.markupPercent??BigInt(0))+BigInt(5000))/BigInt(10000);
  const subtotal=parsed.sourcePrice+markup+(['inlandTransport','oceanTransport','insurance','customs','otherFees'] as const).reduce((sum,key)=>sum+(parsed[key]??BigInt(0)),BigInt(0));
  return {error:false,subtotal:decimal(subtotal),total:missing.length?null:decimal(subtotal),markup:decimal(markup),missing};
}
export const priceTypeLabel=(type?:string)=>({FIXED:'ფიქსირებული ფასი',BUY_NOW:'Buy Now — შესყიდვის ფასი',CURRENT_BID:'მიმდინარე ფსონი — არა საბოლოო ფასი',ESTIMATE:'სავარაუდო ფასი',UNKNOWN:'ფასის ტიპი დასაზუსტებელია'}[type??'UNKNOWN']??'ფასის ტიპი დასაზუსტებელია');
export const supportsCostCurrency=(currency?:string|null)=>currency!=null&&['USD','EUR','GEL'].includes(currency);
export function costTotalLabel(type:string|undefined,complete:boolean,confirmed:boolean){
  if(!complete)return 'შევსებული ხარჯების ჯამი';
  if(type==='CURRENT_BID')return 'მიმდინარე ფსონზე დაფუძნებული გათვლა';
  if(type!=='FIXED'&&type!=='BUY_NOW')return 'სავარაუდო ჯამი — შესყიდვის ფასი დასაზუსტებელია';
  return confirmed?'გადამოწმებული ხარჯების ჯამი':'სავარაუდო სრული ჯამი';
}
