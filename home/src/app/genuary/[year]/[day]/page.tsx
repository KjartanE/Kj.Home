import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DayHost } from "@/components/genuary/DayHost";
import { GENUARY } from "@/constants/genuary";
import { dayTab, sheetAt } from "@/constants/sheets";
import { sheetPreview } from "@/lib/previews";

interface DayPageProps {
  params: Promise<{ year: string; day: string }>;
}

// Only the Days in the registry exist, at two-digit addresses (/genuary/2026/04); anything else is not found.
export const dynamicParams = false;

export function generateStaticParams() {
  return GENUARY.flatMap((entry) =>
    entry.days.map((day) => ({ year: String(entry.year), day: dayTab(entry.year, day.day).split("/")[2] }))
  );
}

async function dayAt(params: DayPageProps["params"]) {
  const { year, day } = await params;
  const sheet = sheetAt(`genuary/${year}/${day}`);
  return sheet?.kind === "day" ? sheet : null;
}

export async function generateMetadata({ params }: DayPageProps): Promise<Metadata> {
  const sheet = await dayAt(params);
  if (!sheet) return {};
  const { year, day } = sheet;
  const title = `${day.prompt} · Genuary ${year.year}`;
  const description = `Genuary ${year.year}, day ${day.day}: “${day.prompt}”.${day.brief ? ` ${day.brief}` : ""}`;
  const url = `/${dayTab(year.year, day.day)}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images: [sheetPreview(sheet)] },
    twitter: { card: "summary_large_image", title, description, images: [sheetPreview(sheet)] }
  };
}

export default async function DayPage({ params }: DayPageProps) {
  const sheet = await dayAt(params);
  if (!sheet) notFound();
  return <DayHost year={sheet.year.year} day={sheet.day.day} />;
}
