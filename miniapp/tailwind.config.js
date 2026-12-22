/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      /* lg = mijoz ilovasining desktop ko'rinishi: 768px dan. Windows'da ekran
         masshtabi 125-150% bo'lsa Telegram oynasi 1024px dan tor chiqadi va
         cho'zilgan mobil ko'rinish ochilardi. adm = admin panel, avvalgidek 1024px. */
      screens: { lg: "768px", adm: "1024px" },
      colors: {
        navy: { DEFAULT: "var(--brand-blue)", deep: "var(--bg)", ink: "var(--ink)", soft: "var(--soft)", line: "var(--line)" },
        paper: "var(--bg)",
      },
      borderRadius: { xl2: "22px" },
      transitionTimingFunction: { out: "cubic-bezier(.23,1,.32,1)", drawer: "cubic-bezier(.32,.72,0,1)", spring: "cubic-bezier(.34,1.56,.64,1)" },
    },
  },
  plugins: [],
}
