import {comparisons} from "./comparisons";
import type {Story} from "./stories";

// Spread 6 buying, 5 comparisons, 4 EV, 3 cost and 2 news slots across the first 20.
export const slots=["cost","compare","ev","buy","news","buy","compare","ev","buy","cost","compare","buy","ev","compare","news","buy","cost","ev","compare","buy"] as const;
export function lane(a:Story){
 if(comparisons.some(x=>x.slug===a.slug))return "compare";
 if(a.topic==="electric")return "ev";
 if(a.topic==="news")return "news";
 if(["us-car-import-cost","shipping-quotes","georgia-car-clearance"].includes(a.slug))return "cost";
 return "buy";
}
export function editorialOrder(all:Story[]):Story[]{
 const left=[...all],ordered:Story[]=[];
 for(const slot of slots){
  const index=left.findIndex(a=>lane(a)===slot);
  if(index>=0)ordered.push(...left.splice(index,1));
 }
 return [...ordered,...left];
}
