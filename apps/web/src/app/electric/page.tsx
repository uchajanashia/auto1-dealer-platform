import Link from "next/link";
import {getLocale} from "../../lib/requestLocale";
import { CatalogSection } from "../../components/catalog";
import { LocalizedContent } from "../../components/LocalizedContent";
import { VehicleIcon } from "../../components/VehicleIcon";
import { catalogHref, parseFilters, type SearchParams } from "../../lib/catalogFilters";
import { localizedMetadata } from "../../lib/localizedMetadata";
import "../search/search-filters.css";
import "./electric.css";

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props) {
  const { filters, error } = parseFilters(await searchParams, "/electric");
  const canonical = catalogHref(filters, Number(filters.page), "/electric") === "/electric";
  return localizedMetadata({
    title: "ელექტრომობილები ამერიკიდან",
    description: "შეადარე ელექტრომობილები ერთი დამუხტვით სვლის მარაგისა და ბატარეის ტევადობის მიხედვით. ნახე გარბენი და ტექნიკური მონაცემები AUTO1-ის კატალოგში.",
    alternates: canonical ? { canonical: "/electric" } : undefined,
    robots: { index: canonical && !error, follow: true },
  });
}

export default async function ElectricPage({ searchParams }: Props) {
  const { filters, error } = parseFilters(await searchParams, "/electric");
  const locale=await getLocale();
  return <LocalizedContent><div className="electric-page">
    <header className="container electric-heading">
      <div><h1>ელექტრომობილები</h1><p>შეარჩიე მანქანა ერთი დამუხტვით სვლის მარაგისა და ბატარეის ტევადობის მიხედვით.</p>{locale!=="ru"&&<Link href="/blog/electric-or-hybrid" className="text-link">{locale==="ka"?"ელექტრო მანქანა თუ ჰიბრიდი?":"Electric or hybrid for Tbilisi?"} ↗</Link>}</div>
      <span className="electric-heading-icon" aria-hidden="true"><VehicleIcon name="bolt" /></span>
    </header>
    <CatalogSection search path="/electric" filters={filters} error={error} />
  </div></LocalizedContent>;
}
