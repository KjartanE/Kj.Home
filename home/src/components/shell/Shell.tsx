import type { ReactNode } from "react";
import { RailDetails } from "./RailDetails";
import { RailTabs } from "./RailTabs";
import { SessionProvider } from "./session";
import { Stage } from "./Stage";

/**
 * The whole site: the Rail and the Stage, never a page that scrolls.
 * Wide screens put the Rail's Tabs and details in one column beside the Stage; narrow screens
 * run the Tabs across the top, the Stage in the middle and the details underneath.
 */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] text-chrome wide:grid-cols-[17.5rem_minmax(0,1fr)] wide:grid-rows-[auto_minmax(0,1fr)]">
        <RailTabs />
        <Stage>{children}</Stage>
        <RailDetails />
      </div>
    </SessionProvider>
  );
}
