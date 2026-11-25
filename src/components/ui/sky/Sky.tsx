'use client';

import { useEffect, useRef } from 'react';
import { sky } from '../tokens';
import { generateStars, type Star } from './stars';
import styles from './Sky.module.css';

const STAR_SEED = 20261124;

/** Radial glows from docs/DESIGN_SYSTEM.md, layer 1. */
const glows = [
  `radial-gradient(38% 46% at 82% 12%, ${sky.glowViolet}, transparent 70%)`,
  `radial-gradient(26% 40% at 98% 38%, ${sky.glowVioletSoft}, transparent 70%)`,
  `radial-gradient(34% 40% at 40% 42%, ${sky.glowBlue}, transparent 72%)`,
  `radial-gradient(30% 36% at 5% 75%, ${sky.glowBlueDeep}, transparent 72%)`,
  `radial-gradient(30% 34% at 60% 70%, ${sky.glowIndigo}, transparent 72%)`,
  `linear-gradient(${sky.base.join(',')})`,
].join(',');

export function drawStars(ctx: CanvasRenderingContext2D, stars: Star[], dpr: number) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = sky.star;
  for (const s of stars) {
    ctx.globalAlpha = s.a;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Fixed space background behind every dashboard page. Decorative: hidden from assistive tech. */
export function Sky() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      drawStars(ctx, generateStars(STAR_SEED, w, h), dpr);
    };
    const onResize = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className={styles.sky} aria-hidden="true" data-testid="sky">
      <div className={styles.layer} style={{ background: glows }} />
      <canvas ref={canvas} className={styles.layer} />
      <svg className={styles.layer} viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sky-orbit" x1="0" x2="1" y1="1" y2="0">
            <stop offset="0" stopColor={sky.orbitFrom} stopOpacity="0.15" />
            <stop offset="0.45" stopColor={sky.orbitMid} stopOpacity="0.9" />
            <stop offset="1" stopColor={sky.orbitTo} stopOpacity="0.7" />
          </linearGradient>
          <radialGradient id="sky-galaxy">
            <stop offset="0" stopColor={sky.star} stopOpacity="0.95" />
            <stop offset="0.35" stopColor={sky.orbitTo} stopOpacity="0.35" />
            <stop offset="1" stopColor={sky.orbitTo} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="sky-halo">
            <stop offset="0" stopColor={sky.star} stopOpacity="1" />
            <stop offset="0.3" stopColor={sky.star} stopOpacity="0.9" />
            <stop offset="0.45" stopColor={sky.orbitMid} stopOpacity="0.45" />
            <stop offset="1" stopColor={sky.orbitMid} stopOpacity="0" />
          </radialGradient>
        </defs>
        <g fill="none" stroke="url(#sky-orbit)" strokeWidth="1.6">
          <ellipse cx="1030" cy="395" rx="930" ry="250" transform="rotate(-17 1030 395)" />
          <ellipse cx="1110" cy="505" rx="900" ry="270" transform="rotate(-13 1110 505)" strokeOpacity="0.5" />
        </g>
        <g fill="url(#sky-galaxy)">
          <ellipse cx="670" cy="95" rx="22" ry="6" transform="rotate(-35 670 95)" />
          <ellipse cx="1665" cy="220" rx="70" ry="13" transform="rotate(28 1665 220)" />
          <ellipse cx="1245" cy="672" rx="48" ry="9" transform="rotate(-14 1245 672)" />
          <ellipse cx="1822" cy="716" rx="36" ry="8" transform="rotate(68 1822 716)" />
        </g>
        <circle cx="1622" cy="115" r="18" fill="url(#sky-halo)" />
      </svg>
      <div
        className={styles.horizon}
        style={{
          background: sky.horizonFill,
          boxShadow: `0 -1px 0 ${sky.horizonGlow}, 0 -18px 60px ${sky.horizonGlow}, inset 0 18px 40px ${sky.horizonGlow}`,
        }}
      />
    </div>
  );
}
