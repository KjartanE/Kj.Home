import type { Metadata } from "next";
import { About } from "@/components/about/About";

export const metadata: Metadata = {
  title: "About",
  description:
    "Kjartan Einarsson — Senior Full Stack Software Engineer in Victoria, BC. Work history, links and résumé."
};

export default function AboutPage() {
  return <About />;
}
