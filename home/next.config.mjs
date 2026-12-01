import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

const PAGE_EXTENSIONS = ["js", "jsx", "ts", "tsx"];

/** @type {(phase: string) => import('next').NextConfig} */
export default function nextConfig(phase) {
  return {
    // A route ending `.dev.ts` exists only under `next dev`: a Day's exports (src/app/dev/export/route.dev.ts) are made
    // on this machine, and nothing of them is in a build.
    pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ["dev.ts", ...PAGE_EXTENSIONS] : PAGE_EXTENSIONS,
    async redirects() {
      // Sketches used to live under /projects; every Tab is now at the root. Redirects run before public files are
      // served, so only addresses without a dot move: a slug never has one, and the old link-preview pictures that
      // lived there (gone since every page got its own, in /previews) always did.
      return [
        { source: "/projects", destination: "/", permanent: true },
        { source: "/projects/:slug([^./]+)", destination: "/:slug", permanent: true }
      ];
    }
  };
}
