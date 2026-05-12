/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          bg: "#0e0f14",
          panel: "#161821",
          line: "#222533",
          mute: "#7f8597",
          text: "#e6e8ef",
          accent: "#7c5cff",
          warm: "#ffb38a",
        },
      },
      fontFamily: {
        sans: [
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Apple SD Gothic Neo",
          "Pretendard Variable",
          "Pretendard",
          "Segoe UI",
          "sans-serif",
        ],
      },
      keyframes: {
        pop: {
          "0%": { opacity: "0", transform: "translateY(6px) scale(0.98)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        typing: {
          "0%, 100%": { opacity: "0.2" },
          "50%": { opacity: "1" },
        },
      },
      animation: {
        pop: "pop 220ms ease-out",
        typing: "typing 1s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
