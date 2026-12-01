/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#7C6CFF",
        secondary: "#0A0B12",
        accent: "#FFB020",
        bg: "#0A0B12",
        card: "#12141F",
        border: "rgba(255,255,255,0.08)",
        success: "#34D399",
        warning: "#FBBF24",
        danger: "#FB7185",
      },
      fontFamily: {
        display: ["'Space Grotesk'", "sans-serif"],
        sans: ["'Inter'", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
      },
    },
  },
  plugins: [],
}
