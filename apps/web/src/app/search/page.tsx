import { CatalogSection } from "../../components/catalog";
import { catalogHref, parseFilters, SearchParams } from "../../lib/catalogFilters";
import type { Metadata } from "next";
export const dynamic = "force-dynamic";
type Props={searchParams:Promise<SearchParams>};
export async function generateMetadata({searchParams}:Props):Promise<Metadata>{
  const {filters,error}=parseFilters(await searchParams);return {title:"ავტომობილები",alternates:{canonical:catalogHref(filters)==="/search"?"/search":undefined},robots:{index:!error&&catalogHref(filters)==="/search",follow:true}};
}
export default async function Search({searchParams}:Props) {
  const {filters,error}=parseFilters(await searchParams);
  return <><div className="container search-heading"><p><a href="/">მთავარი</a><span>/</span>ავტომობილები</p><h1>იპოვე შენი ავტომობილი</h1></div><CatalogSection filters={filters} error={error} search/></>;
}
