import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/crm", "/team", "/calculator"],
    },
    sitemap: "https://auto1.ge/sitemap.xml",
  };
}
