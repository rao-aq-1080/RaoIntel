/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#070B14',
          900: '#0B1120',
          800: '#111827',
          700: '#1E293B',
        },
        brand: {
          violet: '#7C3AED',
          teal: '#14B8A6',
        },
      },
    },
  },
  plugins: [],
}
