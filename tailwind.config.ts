import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // 2026 brand system (from the Figma mockups)
        cream: {
          DEFAULT: "#FBF7F3",
          50: "#FDFBF8",
          100: "#F6F0E9",
          200: "#EFE6DC",
        },
        orange: {
          DEFAULT: "#EB5A00",
          50: "#FFF1E8",
          100: "#FFE0CC",
          600: "#D24E00",
          700: "#C04600", // small text on cream / white text on it: >=4.5:1
        },
        red: { DEFAULT: "#F60504" },
        ink: {
          DEFAULT: "#0A0908",
          soft: "#4F4A45",
          mute: "#6B645D", // 5.4:1 on cream
        },
        veg: { DEFAULT: "#257332", 600: "#1F6B2B" }, // white text on it: 5.9:1
        sun: { DEFAULT: "#F4DF5C" },
        // legacy tokens kept so older, unused components still compile
        pine: { DEFAULT: "#1E3A2E", 900: "#152A21", 700: "#284B39" },
        green: { DEFAULT: "#357853", 600: "#2E6A49", 700: "#265A3D" },
        paper: "#FBF7F3",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        black: ["var(--font-black)", "Impact", "sans-serif"],
        script: ["var(--font-script)", "cursive"],
        display: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "monospace"],
      },
      maxWidth: {
        shell: "1320px",
      },
      borderRadius: {
        card: "28px",
      },
      transitionTimingFunction: {
        smooth: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      transitionDuration: {
        400: "400ms",
      },
      keyframes: {
        marquee: {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-50%)" },
        },
        spin: {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" },
        },
      },
      animation: {
        marquee: "marquee 48s linear infinite",
        "spin-slow": "spin 18s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
