import type { NextConfig } from "next";
import { PHOTO_WIDTHS } from "./lib/imageSizes";

const nextConfig: NextConfig = {
  // Visit note photos (customers/[id]/AddVisitNoteForm.tsx,
  // my-day/VisitNoteForm.tsx) upload straight through Server Actions,
  // which cap request bodies at 1MB by default — nowhere near enough for
  // even one real phone camera photo (commonly 3-8MB), let alone the
  // "multiple" file input letting someone attach several at once. Without
  // this, a photo upload just fails outright (looks like "page couldn't
  // load" on mobile) rather than a clean, catchable error. 15mb covers a
  // handful of typical phone photos in one note; if this turns out to be
  // too tight in practice, raise it further before switching to a
  // streaming Route Handler (the officially recommended approach for
  // genuinely large uploads, but more work than this app's photo sizes
  // currently justify).
  images: {
    // We resize photos ourselves (app/photo) instead of using Vercel's
    // monthly allowance, which the galleries used up.
    loader: "custom",
    loaderFile: "./lib/imageLoader.ts",
    imageSizes: [PHOTO_WIDTHS[0]],
    deviceSizes: PHOTO_WIDTHS.slice(1),
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "15mb",
    },
  },
  // Pages folded into others (2026-12-31); old links and bookmarks.
  async redirects() {
    const portal = Object.entries({
      invoices: "billing",
      payments: "billing",
      autopay: "billing",
      "request-service": "messages",
      notifications: "account",
    }).map(([from, to]) => ({ source: `/portal/${from}`, destination: `/portal/${to}`, permanent: false }));
    return [
      ...portal,
      { source: "/revenue/payouts", destination: "/transactions?deposit=open", permanent: false },
      { source: "/settings/referral-sources", destination: "/reports/referrals", permanent: false },
      { source: "/settings/website-reviews", destination: "/reports/reviews", permanent: false },
      { source: "/reports", destination: "/revenue", permanent: false },
      { source: "/visits", destination: "/jobs", permanent: false },
      { source: "/timecards", destination: "/crew-status", permanent: false },
      { source: "/reports/team-performance", destination: "/crew-status?period=last-90-days", permanent: false },
      { source: "/reactivation", destination: "/customers/intelligence", permanent: false },
      { source: "/reconciliation", destination: "/expenses", permanent: false },
      { source: "/analytics", destination: "/revenue/marketing-return", permanent: false },
      { source: "/revenue/cash-flow", destination: "/revenue/profit-loss#cash", permanent: false },
      { source: "/codes", destination: "/revenue/marketing-return", permanent: false },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/:slug",
        destination: "/r/:slug",
      },
    ];
  },
  async headers() {
    return [
      {
        // Browsers already refuse to cache a service worker script for
        // more than 24h, but CDNs/proxies don't know that rule — this
        // makes sure a fixed sw.js reaches installed devices as fast as
        // possible instead of sitting behind Vercel's default static
        // caching for the public/ folder.
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;