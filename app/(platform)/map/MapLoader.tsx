"use client";

import dynamic from "next/dynamic";

// Leaflet needs a real browser window, so the map itself loads after the page.
export default dynamic(() => import("./MapClient"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-[#6b705c]">Loading map...</div>,
});
