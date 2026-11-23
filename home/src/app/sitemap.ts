import type { MetadataRoute } from "next";
import { SKETCHES } from "@/constants/sketches";

const SITE = "https://www.forritun.dev";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE}/about`, changeFrequency: "monthly", priority: 0.8 },
    ...SKETCHES.map((sketch) => ({ url: `${SITE}/${sketch.slug}`, changeFrequency: "monthly" as const }))
  ];
}
