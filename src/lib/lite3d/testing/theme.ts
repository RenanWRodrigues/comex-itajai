import type { Lite3DTheme } from '../theme';

/** Neutral theme for engine unit tests (the app injects the real one from UI tokens). */
export const testTheme: Lite3DTheme = {
  font: 'Inter, system-ui, sans-serif',
  ink: '#ffffff',
  mut: '#cccccc',
  base: '#000010',
  labelBg: 'rgba(0,0,0,0.8)',
  tipBg: 'rgba(0,0,0,0.9)',
  tipBorder: '#8800ff',
  oceanEdge: '#000040',
  oceanMid: '#000030',
  graticule: 'rgba(255,255,255,0.1)',
  land: '#202060',
  landStroke: 'rgba(100,100,255,0.7)',
  highlightLand: '#206080',
  highlightStroke: '#00ffff',
  atmosphere: '#5b8cff',
  rim: 'rgba(140,190,255,0.5)',
  origin: '#00ffff',
  scale: ['#00ffff', '#8800ff', '#ff0088'],
  floor: 'rgba(30,40,110,0.25)',
  floorGrid: 'rgba(140,150,255,0.2)',
};
