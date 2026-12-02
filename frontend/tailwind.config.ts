import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: { DEFAULT: "#0d1117", panel: "#121822", raised: "#18202c", hover: "#1e2836" },
        line: { DEFAULT: "#263040", soft: "#1c2431" },
        ink: { DEFAULT: "#d6dde6", dim: "#8b97a7", faint: "#5b6676" },
        accent: "#ecad0a",
        primary: "#209dd7",
        secondary: "#753991",
        up: "#26c281",
        down: "#ef5350",
      },
      fontFamily: {
        mono: ["'JetBrains Mono'", "'IBM Plex Mono'", "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
        sans: ["'Inter'", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
