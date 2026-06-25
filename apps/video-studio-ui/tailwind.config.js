export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        panel: "#111b22",
        chrome: "#0a1016",
        line: "#1e323d",
        accent: "#45e0d3",
        muted: "#8aa0ae",
      },
      fontFamily: {
        sans: ["Segoe UI", "system-ui", "sans-serif"],
        mono: ["Consolas", "monospace"],
      },
      boxShadow: {
        studio: "0 20px 60px rgba(0, 0, 0, 0.35)",
      },
    },
  },
  plugins: [],
};
