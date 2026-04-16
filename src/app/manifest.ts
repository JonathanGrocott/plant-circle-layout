import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Plant Circle Layouts",
    short_name: "PC Layouts",
    description: "3D floor-plan annotation and plant-care operations.",
    start_url: "/app",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#649084",
    orientation: "any",
    icons: [
      {
        src: "/next.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
