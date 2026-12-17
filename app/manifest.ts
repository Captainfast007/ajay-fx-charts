import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ajay FX",
    short_name: "Ajay FX",
    description: "Personal forex desk with price alerts",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#131722",
    theme_color: "#131722",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
