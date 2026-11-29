import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/fonts/fonts.css';
import './ui/tokens.css';
import './ui/app.css';
import { App } from './App';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element in index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 500-object frame-rate check: `#bench` in the address (options: `#bench=<actor id>;hide=<css selector>`; the style options only in the dev server or a VITE_BENCH build), or a build made with VITE_BENCH=1 (desktop).
if (location.hash.startsWith('#bench') || import.meta.env.VITE_BENCH === '1') void import('./dev/bench').then((b) => b.benchFromHash(location.hash));
