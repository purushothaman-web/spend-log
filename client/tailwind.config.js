/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope', 'Noto Sans Tamil', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        emeraldBrand: {
          primary: '#00745B',
          accent: '#29C491',
          ink: '#123D34',
          secondary: '#586D67',
          canvas: '#F4F9F6',
          surface: '#FFFFFF',
          active: '#E5F7EF',
          border: '#DFE8E4',
        },
      },
    },
  },
  plugins: [],
};
