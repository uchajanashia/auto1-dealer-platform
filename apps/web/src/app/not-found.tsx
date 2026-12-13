import Link from "next/link";
import {getLocale} from "../lib/requestLocale";
import {localizedHref} from "../lib/locale";
export default async function NotFound(){
  const locale=await getLocale();
  const [heading,hint,search,blog,brands]={
    ka:["გვერდი ვერ მოიძებნა","ჩაწერე მარკა, მოდელი ან VIN კოდი","მოძებნე","ავტობლოგი","ყველა მარკა"],
    en:["Page not found","Enter a make, model or VIN","Search","Car journal","All makes"],
    ru:["Страница не найдена","Марка, модель или VIN","Найти","Автоблог","Все марки"],
  }[locale];
  return <section className="container missing-page">
    <p className="eyebrow">AUTO1 / 404</p><h1>{heading}</h1>
    <form action={localizedHref("/search",locale)} role="search">
      <input name="q" type="search" aria-label={hint} placeholder={hint} maxLength={120}/>
      <button className="button">{search}</button>
    </form>
    <Link className="text-link" href={localizedHref("/brands",locale)}>{brands} ↗</Link>{" · "}
    <Link className="text-link" href={localizedHref("/blog",locale)}>{blog} ↗</Link>
  </section>;
}
