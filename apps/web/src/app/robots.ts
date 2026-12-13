import type { MetadataRoute } from "next";
import {headers} from "next/headers";
import {isIndexableHost,siteUrl} from "../lib/seo";
export const dynamic="force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!isIndexableHost((await headers()).get("host"))) {
    return {rules: {userAgent: "*", disallow: "/"}};
  }
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/api/v1/media/"],
      disallow: ["/api/", "/crm", "/team", "/calculator"],
    },
    sitemap: siteUrl+"/sitemap.xml",
  };
}
