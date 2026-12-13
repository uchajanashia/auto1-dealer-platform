import {LocalizedContent} from "../../components/LocalizedContent";
import {localizedMetadata} from "../../lib/localizedMetadata";
import { CatalogSection } from "../../components/catalog";
import { catalogHref, parseFilters, SearchParams } from "../../lib/catalogFilters";
import type { Metadata } from "next";
import "./search-filters.css";
export const dynamic = "force-dynamic";
type Props={searchParams:Promise<SearchParams>};
import {getLocale} from "../../lib/requestLocale";
import {requestCatalogOptions} from "../../lib/requestCatalog";
import {exactModel,activeModels,modelCopy} from "../../lib/modelDirectory";
import {ModelLinks} from "../../components/Discovery";
import {availableMakes,makeCopy,makePath,singleMake} from "../../lib/catalogSeo";
import {pageMetadata,importGuide} from "../../lib/pageCopy";

async function searchPage(params:SearchParams) {
  const {filters,error}=parseFilters(params);
  const locale=await getLocale();
  const candidate=singleMake(filters,error);
  const make=candidate && availableMakes(await requestCatalogOptions(false)).includes(candidate)?candidate:null;
  const match=exactModel(filters,error);
  const models=make||match?activeModels(await requestCatalogOptions(false)):[];
  const model=match&&models.find(m=>m.path===match.path);
  const canonical=error?undefined:model?model.path:make?makePath(make):catalogHref(filters)==="/search"?"/search":undefined;
  const copy=model?modelCopy(model,locale):make?makeCopy(make,locale):pageMetadata("search",locale);
  return {filters,error,make,canonical,copy,models};
}
export async function generateMetadata({searchParams}:Props):Promise<Metadata>{
  const {canonical,copy}=await searchPage(await searchParams);
  return localizedMetadata({
    ...copy,alternates:canonical?{canonical}:undefined,
    robots:{index:Boolean(canonical),follow:true},
  });
}
export default async function Search({searchParams}:Props) {
  const {filters,error,make,copy,models}=await searchPage(await searchParams);
  return <LocalizedContent>{<><div className="container search-heading">
    <p><a href="/">მთავარი</a><span>/</span>ავტომობილები</p>
    <h1>{copy.title}</h1>
    {make&&<div><a className="text-link" href="/services">{importGuide[await getLocale()][4]} ↗</a></div>}
  </div>{make&&<ModelLinks models={models.filter(m=>m.make===make)}/>}<CatalogSection filters={filters} error={error} search/></>}</LocalizedContent>;
}
