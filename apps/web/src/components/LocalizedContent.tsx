"use client";
import {usePathname,useSearchParams} from "next/navigation";
import {Children,cloneElement,createContext,isValidElement,useContext,type ReactNode} from "react";
import {localizedHref,pageLocales,type Locale} from "../lib/locale";
import {translate} from "../lib/translations";

const Language=createContext<Locale>("ka");
export function LocaleProvider({locale,children}:{locale:Locale;children:ReactNode}){return <Language.Provider value={locale}>{children}</Language.Provider>;}
export function useLocale(){return useContext(Language);}
// Translate the rendered view, before HTML is emitted. Never edit input values,
// source data, IDs, media URLs, event handlers or the DOM after hydration.
export function LocalizedContent({children}:{children:ReactNode}){
  const locale=useLocale();
  function visit(node:ReactNode):ReactNode {
    if(typeof node==="string")return translate(node,locale);
    if(!isValidElement<Record<string,unknown>>(node))return node;
    if(node.type===LocalizedContent)return node;
    const props:Record<string,unknown>={};
    for(const key of ["title","alt","aria-label","placeholder"]){if(typeof node.props[key]==="string")props[key]=translate(node.props[key] as string,locale);}
    for(const key of ["href","action"]){if(typeof node.props[key]==="string")props[key]=localizedHref(node.props[key] as string,locale);}
    if(node.props.children!==undefined && node.type!=="script" && node.type!=="style")props.children=Children.map(node.props.children as ReactNode,visit);
    return cloneElement(node,props);
  }
  return Children.map(children,visit);
}
export function LanguageSwitcher({path}:{path:string}){
  const locale=useLocale(),pathname=usePathname(),query=useSearchParams(),current=(pathname??path)+(query.size?"?"+query.toString():"");return <nav className="language-switcher" aria-label={translate("ენის არჩევა",locale)}>{pageLocales(current).map(value=><a href={localizedHref(current,value)} key={value} lang={value} hrefLang={value} aria-current={locale===value?"page":undefined} aria-label={{ka:"KA — ქართული",en:"EN — English",ru:"RU — Русский"}[value]}>{value.toUpperCase()}</a>)}</nav>;
}
