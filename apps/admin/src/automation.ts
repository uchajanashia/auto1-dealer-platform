import type { VehicleFilterGroup } from "./vehicleFilters";
export type RuleAction="INVENTORY"|"PUBLISH"|"HIDE"|"EXCLUDE";
export type RuleConditions={priceMin:number|null;priceMax:number|null;currency:string;mileageMin:number|null;mileageMax:number|null;fuel:string;transmission:string;location:string;vins:string[];excludedVins:string[];sourceIds:string[];excludedSourceIds:string[]};
export type RuleSeed={filterGroups?:VehicleFilterGroup[];sourceIds?:string[];action?:RuleAction};
export const blankConditions=():RuleConditions=>({priceMin:null,priceMax:null,currency:"",mileageMin:null,mileageMax:null,fuel:"",transmission:"",location:"",vins:[],excludedVins:[],sourceIds:[],excludedSourceIds:[]});
export const actionLabels:Record<RuleAction,string>={INVENTORY:"დასამტკიცებლად დატოვება",PUBLISH:"გამოქვეყნება",HIDE:"საიტიდან მოხსნა",EXCLUDE:"გამონაკლისი"};
export function conditionError(c:RuleConditions,hasGroups:boolean):string{
 if([c.priceMin,c.priceMax,c.mileageMin,c.mileageMax].some(v=>v!==null&&(!Number.isFinite(v)||v<0)))return "ფასი და გარბენი უნდა იყოს დადებითი რიცხვი ან 0.";
 if(c.priceMin!==null&&c.priceMax!==null&&c.priceMin>c.priceMax||c.mileageMin!==null&&c.mileageMax!==null&&c.mileageMin>c.mileageMax)return "საწყისი მნიშვნელობა საბოლოოზე მეტი არ უნდა იყოს.";
 if((c.priceMin!==null||c.priceMax!==null)&&!c.currency)return "ფასის პირობისთვის აირჩიეთ ვალუტა.";
 if([c.mileageMin,c.mileageMax].some(v=>v!==null&&!Number.isSafeInteger(v)))return "გარბენი მიუთითეთ მთელ რიცხვად.";
 if([c.vins,c.excludedVins].some(v=>v.length>100||v.some(x=>! /^[A-Z0-9-]{1,80}$/i.test(x))))return "მიუთითეთ მაქსიმუმ 100 VIN, თითოეული ცალკე ხაზზე.";
 if(!hasGroups&&!c.vins.length&&!c.sourceIds.length&&c.priceMin===null&&c.priceMax===null&&!c.currency&&c.mileageMin===null&&c.mileageMax===null&&!c.fuel&&!c.transmission&&!c.location)return "აირჩიეთ მანქანები ან მიუთითეთ ერთი პირობა მაინც.";
 return "";
}
export function conditionSummary(c:RuleConditions):string{return [c.priceMin!==null||c.priceMax!==null?`ფასი ${c.priceMin??"0"}–${c.priceMax??"∞"} ${c.currency}`:c.currency,c.mileageMin!==null||c.mileageMax!==null?`${c.mileageMin??"0"}–${c.mileageMax??"∞"} კმ`:"",c.fuel,c.transmission,c.location,c.vins.length?`${c.vins.length} VIN`:"",c.sourceIds.length?`${c.sourceIds.length} არჩეული მანქანა`:"",c.excludedVins.length||c.excludedSourceIds.length?`${c.excludedVins.length+c.excludedSourceIds.length} გამონაკლისი`:""].filter(Boolean).join(" · ");}
