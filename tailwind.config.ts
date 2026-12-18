import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Cinzel', 'Georgia', 'serif'],
        cinzel: ['Cinzel', 'Georgia', 'serif'],
        system: ["'Chakra Petch'", "'Rajdhani'", 'Inter', 'system-ui', 'sans-serif'],
        hud: ["'Rajdhani'", "'Chakra Petch'", 'Inter', 'system-ui', 'sans-serif'],
        'comic-display': ['Bangers', "'Barlow Condensed'", 'sans-serif'],
        'comic-title': ["'Barlow Condensed'", 'Inter', 'sans-serif'],
        'comic-body': ["'Comic Neue'", 'Inter', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        inter: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      colors: {
        parchment: {
          50: '#faf6ec',
          100: '#f3ebd7',
          200: '#e6d6b5',
          300: '#d5bd8c',
          400: '#bfa065',
          500: '#a68548',
        },
        ink: {
          900: '#16110d',
          800: '#241c15',
          700: '#3a2e23',
        },
      },
    },
  },
  plugins: [],
};

export default config;
