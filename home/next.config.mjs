/** @type {import('next').NextConfig} */
const nextConfig = {
  pageExtensions: ["js", "jsx", "ts", "tsx"],
  async redirects() {
    // Sketches used to live under /projects; every Tab is now at the root. Redirects run before public
    // files are served, and the link-preview images still live in /projects, so only addresses without a
    // dot move: a slug never has one, and a file always does.
    return [
      { source: "/projects", destination: "/", permanent: true },
      { source: "/projects/:slug([^./]+)", destination: "/:slug", permanent: true }
    ];
  }
};

export default nextConfig;
