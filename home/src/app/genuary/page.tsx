import { redirect } from "next/navigation";
import { LATEST_GENUARY, coverTab } from "@/constants/sheets";

/** `/genuary` has no sheet of its own: it opens the latest year's cover. */
export default function Genuary() {
  redirect(`/${coverTab(LATEST_GENUARY.year)}`);
}
