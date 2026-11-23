/** @type {import('next').NextConfig} */
const nextConfig = {
  pageExtensions: ["js", "jsx", "ts", "tsx"],
  async redirects() {
    // Sketches used to live under /projects; every Tab is now at the root.
    return [
      { source: "/projects", destination: "/", permanent: true },
      { source: "/projects/:slug", destination: "/:slug", permanent: true }
    ];
  }
};

export default nextConfig;
