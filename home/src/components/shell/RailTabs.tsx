"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";
import { ABOUT_TAB, SKETCHES } from "@/constants/sketches";
import { cn } from "@/lib/utils";

const NEXT_KEYS = ["ArrowDown", "ArrowRight"];
const PREVIOUS_KEYS = ["ArrowUp", "ArrowLeft"];

/** The Rail's Tabs: the About tab (the name), then every Sketch. Arrow keys step through them. */
export function RailTabs() {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);

  // On narrow screens the Tabs scroll sideways: keep the open one in view. Only the strip scrolls.
  useEffect(() => {
    const strip = nav.current;
    const open = strip?.querySelector<HTMLAnchorElement>('a[aria-current="page"]');
    if (!strip || !open || strip.scrollWidth <= strip.clientWidth) return;
    const hidden =
      open.offsetLeft < strip.scrollLeft || open.offsetLeft + open.offsetWidth > strip.scrollLeft + strip.clientWidth;
    if (hidden) strip.scrollLeft = open.offsetLeft - 12;
  }, [pathname]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = NEXT_KEYS.includes(event.key) ? 1 : PREVIOUS_KEYS.includes(event.key) ? -1 : 0;
    if (!step || !nav.current) return;
    const links = Array.from(nav.current.querySelectorAll("a"));
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (current === -1) return;
    event.preventDefault();
    links[Math.min(Math.max(current + step, 0), links.length - 1)].focus();
  };

  return (
    <nav
      ref={nav}
      aria-label="Tabs"
      onKeyDown={onKeyDown}
      className="relative flex gap-x-[2ch] overflow-x-auto border-b border-ink px-3 py-2 whitespace-nowrap wide:col-start-1 wide:row-start-1 wide:block wide:overflow-visible wide:border-r wide:border-b-0 wide:px-4 wide:pt-4 wide:pb-3">
      <Tab href={`/${ABOUT_TAB}`} label="kjartan einarsson" open={pathname === `/${ABOUT_TAB}`} />
      <ul className="contents wide:mt-3 wide:block">
        {SKETCHES.map((sketch) => (
          <li key={sketch.slug} className="contents wide:block">
            <Tab href={`/${sketch.slug}`} label={sketch.slug} open={pathname === `/${sketch.slug}`} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Tab({ href, label, open }: { href: string; label: string; open: boolean }) {
  // Clicking the tab that's already open does nothing.
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (open) event.preventDefault();
  };

  return (
    <Link
      href={href}
      aria-current={open ? "page" : undefined}
      onClick={onClick}
      className={cn("flex shrink-0 cursor-pointer text-ink", open && "font-bold")}>
      <span aria-hidden="true" className={cn("w-[2ch] shrink-0 wide:inline-block", open ? "inline-block" : "hidden")}>
        {open ? "▸" : ""}
      </span>
      {label}
    </Link>
  );
}
