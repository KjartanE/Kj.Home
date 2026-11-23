"use client";

import ThreeScene from "./ThreeScene";

export default function ChladniSketch() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="h-[min(800px,100vmin)] w-[min(800px,100vmin)]">
        <ThreeScene />
      </div>
    </div>
  );
}
