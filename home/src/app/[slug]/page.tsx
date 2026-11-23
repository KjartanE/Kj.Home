import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SketchHost } from "@/components/shell/SketchHost";
import { SKETCHES, getSketch } from "@/constants/sketches";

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
  if (!sketch) return {};
  return {
    title: sketch.title,
    description: sketch.longDescription,
    alternates: { canonical: `/${sketch.slug}` },
    openGraph: {
      title: sketch.title,
      description: sketch.longDescription,
      url: `/${sketch.slug}`,
      images: sketch.image ? [sketch.image] : undefined
    },
    twitter: {
      title: sketch.title,
      description: sketch.longDescription,
      images: sketch.image ? [sketch.image] : undefined
    }
  };
}

export default async function SketchPage({ params }: SketchPageProps) {
  const sketch = getSketch((await params).slug);
  if (!sketch) notFound();
  return <SketchHost slug={sketch.slug} />;
}
