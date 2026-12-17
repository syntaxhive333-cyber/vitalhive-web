export default function manifest() {
  return {
    name: "VitalHive — AI Health Companion",
    short_name: "VitalHive",
    description: "Daily Health Score, AI coach, activity, food, sleep and workouts.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#e9f6ef",
    theme_color: "#0b6b5c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
