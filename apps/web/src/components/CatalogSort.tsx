"use client";
import {translate} from "../lib/translations";
import {localizedHref} from "../lib/locale";
import {LocalizedContent,useLocale} from "./LocalizedContent";
import {SelectPicker} from "./SelectPicker";
import {useRouter} from "next/navigation";
import {catalogHref} from "../lib/catalogFilters";
import Form from "next/form";
import { CatalogFilters, type CatalogPath, filterKeys, sortOptions } from "../lib/catalogFilters";
export function CatalogSort({filters,path="/search"}:{filters:CatalogFilters;path?:CatalogPath}){
  const router=useRouter();const locale=useLocale();
  return <LocalizedContent><Form action={path} className="catalog-sort" data-catalog-picker-boundary data-electric={path==="/electric"||undefined} aria-label="შედეგების დალაგება">
    {filterKeys.filter(key=>key!=="page"&&key!=="sort"&&filters[key]).map(key=><input key={key} type="hidden" name={key} value={filters[key]}/>)}
    <SelectPicker allowClear={false} name="sort" label="დალაგება" value={filters.sort} options={Object.entries(sortOptions).map(([value,label])=>({value,label:value.startsWith("price")?translate(label,locale)+" ("+(filters.currency||"USD")+")":label}))} onChange={sort=>router.replace(localizedHref(catalogHref({...filters,sort,page:"1"},1,path),locale),{scroll:false})}/>
    <noscript><button className="sort-apply" type="submit">დალაგება</button></noscript>

  </Form></LocalizedContent>;
}
