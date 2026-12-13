import type {Metadata} from "next";
import {headers} from "next/headers";
import {getLocale} from "./requestLocale";
import {languageAlternates} from "./locale";
import {translate} from "./translations";
import {isIndexableHost,siteUrl} from "./seo";

export async function requestIsIndexable() {
  const incoming = await headers();
  return isIndexableHost(incoming.get("host")) && !incoming.has("x-auto1-preview");
}
export async function localizedMetadata(metadata:Metadata):Promise<Metadata>{
  const locale=await getLocale();
  const canonical=metadata.alternates?.canonical;
  const alternates=typeof canonical==="string"?languageAlternates(canonical,locale):undefined;
  const title=typeof metadata.title==="string"?translate(metadata.title,locale):metadata.title;
  const description=metadata.description?translate(metadata.description,locale):metadata.description;
  const socialTitle=typeof title==="string"?title:title && "absolute" in title?title.absolute:undefined;
  return {
    ...metadata,title,description,
    ...(alternates?{alternates}:{}),
    openGraph:{
      ...(metadata.openGraph??{type:"website" as const}),siteName:"AUTO1",
      locale:{ka:"ka_GE",en:"en_US",ru:"ru_RU"}[locale],
      title:socialTitle??undefined,description:description??undefined,
      ...(alternates?{url:siteUrl+alternates.canonical}:{}),
    },
    ...(await requestIsIndexable()?{}:{robots:{index:false,follow:false}}),
  };
}
