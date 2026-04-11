import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Plant Circle Spatial",
    short_name: "PlantCircle",
    description: "3D floor-plan annotation and plant-care operations.",
    start_url: "/app",
    display: "standalone",
    background_color: "#f0fdf4",
    theme_color: "#065f46",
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
