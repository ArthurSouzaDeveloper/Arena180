/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "system-ui", "sans-serif"],
      },
      colors: {
        // Arena180 design tokens. Navy structure, graphite text, one blue for actions.
        navy: { DEFAULT: "#0B1A30", 800: "#13243F", 700: "#1A2C4A", 600: "#243A5E", line: "#1E3150" },
        ink: { DEFAULT: "rgb(var(--c-ink) / <alpha-value>)", soft: "rgb(var(--c-ink-soft) / <alpha-value>)", muted: "rgb(var(--c-ink-muted) / <alpha-value>)", faint: "rgb(var(--c-ink-faint) / <alpha-value>)" },
        line: { DEFAULT: "rgb(var(--c-line) / <alpha-value>)", strong: "rgb(var(--c-line-strong) / <alpha-value>)", soft: "rgb(var(--c-line-soft) / <alpha-value>)" },
        surface: { DEFAULT: "rgb(var(--c-surface) / <alpha-value>)", raised: "rgb(var(--c-surface-raised) / <alpha-value>)", sunken: "rgb(var(--c-surface-sunken) / <alpha-value>)" },
        brand: { DEFAULT: "rgb(var(--c-brand) / <alpha-value>)", hover: "rgb(var(--c-brand-hover) / <alpha-value>)", soft: "rgb(var(--c-brand-soft) / <alpha-value>)", ring: "rgb(var(--c-brand-ring) / <alpha-value>)", on: "rgb(var(--c-on-brand) / <alpha-value>)" },
        ok: { DEFAULT: "rgb(var(--c-ok) / <alpha-value>)", soft: "rgb(var(--c-ok-soft) / <alpha-value>)" },
        warn: { DEFAULT: "rgb(var(--c-warn) / <alpha-value>)", soft: "rgb(var(--c-warn-soft) / <alpha-value>)" },
        bad: { DEFAULT: "rgb(var(--c-bad) / <alpha-value>)", soft: "rgb(var(--c-bad-soft) / <alpha-value>)" },
        mens: { DEFAULT: "rgb(var(--c-mens) / <alpha-value>)", soft: "rgb(var(--c-mens-soft) / <alpha-value>)" },
      },
      boxShadow: {
        pop: "0 12px 32px -8px rgba(11, 26, 48, 0.25)",
      },
      keyframes: {
        "toast-in": { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "none" } },
      },
      animation: { "toast-in": "toast-in 160ms ease-out" },
    },
  },
  plugins: [],
};
