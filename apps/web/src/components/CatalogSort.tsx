"use client";
import {SelectPicker} from "./SelectPicker";
import {useRouter} from "next/navigation";
import {catalogHref} from "../lib/catalogFilters";
import Form from "next/form";
import { CatalogFilters, filterKeys, sortOptions } from "../lib/catalogFilters";
export function CatalogSort({filters}:{filters:CatalogFilters}){
  const router=useRouter();
  return <Form action="/search" className="catalog-sort" aria-label="შედეგების დალაგება">
    {filterKeys.filter(key=>key!=="page"&&key!=="sort"&&filters[key]).map(key=><input key={key} type="hidden" name={key} value={filters[key]}/>)}
    <SelectPicker allowClear={false} name="sort" label="დალაგება" value={filters.sort} options={Object.entries(sortOptions).map(([value,label])=>({value,label,disabled:value.startsWith("price")&&!filters.currency}))} onChange={sort=>router.replace(catalogHref({...filters,sort,page:"1"}),{scroll:false})}/>
    <noscript><button className="sort-apply" type="submit">დალაგება</button></noscript>
    {!filters.currency&&<span className="sort-hint">ფასით დალაგებისთვის აირჩიე ვალუტა</span>}
  </Form>;
}
