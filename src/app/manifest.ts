import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Quotidien — votre espace de gestion",
    short_name: "Quotidien",
    description: "Gérez votre argent, vos factures, votre planning et vos rendez-vous.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f8f5",
    theme_color: "#214f40",
    icons: [
      { src: "/icons/quotidien-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/quotidien-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/quotidien-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/quotidien-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
