import type { MetadataRoute } from "next";

const PUBLIC_ROUTES = ["", "/about", "/trust", "/help", "/contact", "/privacy", "/terms", "/careers"];

export default function sitemap(): MetadataRoute.Sitemap {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return PUBLIC_ROUTES.map((path) => ({ url: `${site}${path}` }));
}
