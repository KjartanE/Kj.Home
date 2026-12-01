import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CoverSheet } from "@/components/genuary/CoverSheet";
import { GENUARY } from "@/constants/genuary";
import { sheetAt } from "@/constants/sheets";
import { sheetPreview } from "@/lib/previews";

interface CoverPageProps {
  params: Promise<{ year: string }>;
}

// Only the years in the registry exist; anything else is the not-found page.
export const dynamicParams = false;

export function generateStaticParams() {
  return GENUARY.map((entry) => ({ year: String(entry.year) }));
}

async function coverAt(params: CoverPageProps["params"]) {
  const sheet = sheetAt(`genuary/${(await params).year}`);
  return sheet?.kind === "cover" ? sheet : null;
}

export async function generateMetadata({ params }: CoverPageProps): Promise<Metadata> {
  const cover = await coverAt(params);
  if (!cover) return {};
  const title = `Genuary ${cover.year.year}`;
  const description = `${cover.year.description}, by Kjartan Einarsson.`;
  const url = `/genuary/${cover.year.year}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images: [sheetPreview(cover)] },
    twitter: { card: "summary_large_image", title, description, images: [sheetPreview(cover)] }
  };
}

export default async function CoverPage({ params }: CoverPageProps) {
  const cover = await coverAt(params);
  if (!cover) notFound();
  return <CoverSheet year={cover.year.year} />;
}
