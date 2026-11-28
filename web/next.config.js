/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV !== "production";

// Voice SDK (VAPI → Daily) loads its call engine from *.daily.co (fallback hosts: dailywebrtc.com/.net)
// via a plain <script> tag (TalkToAgent passes avoidEval:true — NO 'unsafe-eval' needed) and talks over https/wss.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://*.daily.co https://*.dailywebrtc.com https://*.dailywebrtc.net https://*.vapi.ai${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https: wss:",
  "worker-src 'self' blob:",
  "frame-src https://*.daily.co https://*.dailywebrtc.com https://*.dailywebrtc.net",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Hide the Next.js "N" / Turbopack floating badge (dev-only tooling, not part of the product)
  devIndicators: false,
  logging: {
    fetches: { fullUrl: false },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Archive audio/json is private behind login — never cache in shared caches
        source: "/call-archive/:path*",
        headers: [{ key: "Cache-Control", value: "private, max-age=300" }],
      },
    ];
  },
};

module.exports = nextConfig;
