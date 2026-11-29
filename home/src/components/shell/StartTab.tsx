"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ALL_TABS } from "@/constants/sheets";
import { FIRST_VISIT_SLUG } from "@/constants/sketches";
import { browserStorage } from "@/lib/saved-state";
import { startTab } from "@/lib/start-tab";

/** `/` has no content of its own: it reopens the visitor's last tab, or the first-visit Sketch. */
export function StartTab() {
  const router = useRouter();

  useEffect(() => {
    router.replace(`/${startTab(browserStorage, ALL_TABS, FIRST_VISIT_SLUG)}`);
  }, [router]);

  return null;
}
