"use client";

import * as React from "react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";

import { cn } from "@/lib/utils";

/**
 * Collapsible groups of Controls: `▸ SHAPE` closed, `▾ SHAPE` open. Opens and closes instantly. The title is lettered
 * as a group's title is (`ControlGroup`), in the title block's small capitals, but in ink, since it is a button.
 */

const Accordion = AccordionPrimitive.Root;

const AccordionItem = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Item>
>(({ className, ...props }, ref) => <AccordionPrimitive.Item ref={ref} className={cn(className)} {...props} />);
AccordionItem.displayName = "AccordionItem";

const AccordionTrigger = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Header className="flex snap-start">
    {/*
     * The whole row and the empty lane above it take the pointer. It answers like an Action, on the title alone: a
     * mouse over the row underlines the title, and pressing inks `▾ SHAPE` solid.
     */}
    <AccordionPrimitive.Trigger
      ref={ref}
      className={cn(
        "group flex flex-1 cursor-pointer items-baseline pt-6 text-left text-ink [-webkit-tap-highlight-color:transparent]",
        className
      )}
      {...props}>
      <span className="flex items-baseline gap-[1ch] group-active:bg-ink group-active:text-paper">
        <span aria-hidden="true" className="group-data-[state=open]:hidden">
          ▸
        </span>
        <span aria-hidden="true" className="hidden group-data-[state=open]:inline">
          ▾
        </span>
        <span className="text-label uppercase underline-offset-[0.25rem] group-hover:underline group-active:no-underline">
          {children}
        </span>
      </span>
    </AccordionPrimitive.Trigger>
  </AccordionPrimitive.Header>
));
AccordionTrigger.displayName = AccordionPrimitive.Trigger.displayName;

const AccordionContent = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Content ref={ref} {...props}>
    <div className={cn("*:snap-start", className)}>{children}</div>
  </AccordionPrimitive.Content>
));
AccordionContent.displayName = AccordionPrimitive.Content.displayName;

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
