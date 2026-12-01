import type { Metadata } from "next";
import { About } from "@/components/about/About";
import { ABOUT_TAB } from "@/constants/sketches";
import { previewImage } from "@/lib/previews";

const description =
  "Kjartan Einarsson — Senior Full Stack Software Engineer in Victoria, BC. Work history, links and résumé.";
const preview = previewImage(ABOUT_TAB, "About: Kjartan Einarsson's title block");

export const metadata: Metadata = {
  title: "About",
  description,
  openGraph: { title: "About", description, url: `/${ABOUT_TAB}`, images: [preview] },
  twitter: { card: "summary_large_image", title: "About", description, images: [preview] }
};

export default function AboutPage() {
  return <About />;
}
