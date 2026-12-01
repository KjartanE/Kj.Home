import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SketchHost } from "@/components/shell/SketchHost";
import { sheetAt } from "@/constants/sheets";
import { SKETCHES, getSketch } from "@/constants/sketches";
import { sheetPreview } from "@/lib/previews";

interface SketchPageProps {
  params: Promise<{ slug: string }>;
}

// Only the Sketches in the registry exist; anything else is the not-found page.
export const dynamicParams = false;

export function generateStaticParams() {
  return SKETCHES.map((sketch) => ({ slug: sketch.slug }));
}

export async function generateMetadata({ params }: SketchPageProps): Promise<Metadata> {
  const sketch = getSketch((await params).slug);
  const sheet = sketch && sheetAt(sketch.slug);
  if (!sketch || !sheet) return {};
  const images = [sheetPreview(sheet)];
  return {
    title: sketch.title,
    description: sketch.longDescription,
    alternates: { canonical: `/${sketch.slug}` },
    openGraph: {
      title: sketch.title,
      description: sketch.longDescription,
      url: `/${sketch.slug}`,
      images
    },
    twitter: {
      card: "summary_large_image",
      title: sketch.title,
      description: sketch.longDescription,
      images
    }
  };
}

export default async function SketchPage({ params }: SketchPageProps) {
  const sketch = getSketch((await params).slug);
  if (!sketch) notFound();
  return <SketchHost slug={sketch.slug} />;
}
