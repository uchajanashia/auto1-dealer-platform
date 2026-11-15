export type VehicleFilterGroup = {makes:string[];models:string[];yearMin:number|null;yearMax:number|null};
export type FilterGroupDraft = {makes:string[];models:string[];yearMin:string;yearMax:string};
export type VehicleFilterOptions = {makes:{name:string;models:string[]}[];truncated:boolean};
type LegacyFilters = {make?:string;model?:string;yearMin?:number|null;yearMax?:number|null;filterGroups?:VehicleFilterGroup[]|null};
export const blankGroup=():FilterGroupDraft=>({makes:[],models:[],yearMin:"",yearMax:""});
export const emptyGroup=(group:FilterGroupDraft)=>!group.makes.length&&!group.models.length&&!group.yearMin&&!group.yearMax;
export const cleanValues=(values:string[])=>Array.from(new Map(values.map(value=>[value.trim().toLocaleLowerCase(),value.trim()])).values()).filter(Boolean);
export function draftGroups(value:LegacyFilters):FilterGroupDraft[]{
  const groups=value.filterGroups??[{makes:value.make?[value.make]:[],models:value.model?[value.model]:[],yearMin:value.yearMin??null,yearMax:value.yearMax??null}];
  return groups.length?groups.map(group=>({...group,makes:[...group.makes],models:[...group.models],yearMin:group.yearMin?.toString()??"",yearMax:group.yearMax?.toString()??""})):[blankGroup()];
}
export function groupError(groups:FilterGroupDraft[],required=false):string{
  if(!groups.length)return required?"მიუთითეთ ერთი პირობა მაინც: მარკა, მოდელი ან წელი.":"";
  if(groups.length>10)return "შეგიძლიათ დაამატოთ მაქსიმუმ 10 ჯგუფი.";
  for(const [index,group] of groups.entries()){
    if(emptyGroup(group)){
      if(groups.length===1&&!required)return "";
      return `ჯგუფი ${index+1} ცარიელია — აირჩიეთ პირობა ან წაშალეთ ჯგუფი.`;
    }
    if(group.makes.length>50||group.models.length>50||[...group.makes,...group.models].some(value=>!value.trim()||value.trim().length>80))return `ჯგუფი ${index+1}: აირჩიეთ მაქსიმუმ 50 მარკა და 50 მოდელი; სახელი — 80 სიმბოლომდე.`;
    for(const year of [group.yearMin,group.yearMax])if(year&&(!/^\d{4}$/.test(year)||Number(year)<1900||Number(year)>2100))return `ჯგუფი ${index+1}: წელი უნდა იყოს 1900-დან 2100-მდე.`;
    if(group.yearMin&&group.yearMax&&Number(group.yearMin)>Number(group.yearMax))return `ჯგუფი ${index+1}: საწყისი წელი ბოლო წელზე მეტი არ უნდა იყოს.`;
  }
  return "";
}
export function filterGroups(groups:FilterGroupDraft[]):VehicleFilterGroup[]{
  if(groups.length===1&&emptyGroup(groups[0]))return [];
  return groups.map(group=>({makes:cleanValues(group.makes),models:cleanValues(group.models),yearMin:group.yearMin?Number(group.yearMin):null,yearMax:group.yearMax?Number(group.yearMax):null}));
}
export function groupSummary(group:FilterGroupDraft):string{
  const years=group.yearMin&&group.yearMax?`${group.yearMin}–${group.yearMax}`:group.yearMin?`${group.yearMin} წლიდან`:group.yearMax?`${group.yearMax} წლის ჩათვლით`:"ყველა წელი";
  return [group.makes.join(", ")||"ყველა მარკა",group.models.join(", ")||"ყველა მოდელი",years].join(" · ");
}
