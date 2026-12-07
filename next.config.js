/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  // lets phones on the local network load dev-only assets (HMR) from `next dev -H 0.0.0.0`
  allowedDevOrigins: ["192.168.1.*"],
  swcMinify: true,
  i18n: {
    locales: ["en"],
    defaultLocale: "en",
  },
  // the old section pages now live as panels on the homepage
  async redirects() {
    return [
      { source: "/space/work", destination: "/#work", permanent: true },
      { source: "/space/skills", destination: "/#toolbox", permanent: true },
      { source: "/space/contact", destination: "/#contact", permanent: true },
      { source: "/projects", destination: "/#lab", permanent: true },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
};

module.exports = nextConfig;
