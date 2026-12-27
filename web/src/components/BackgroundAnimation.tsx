import React, { useEffect, useRef } from 'react';
import type { BackgroundAnimationId } from '../types';

export interface BackgroundAnimationOption {
  id: BackgroundAnimationId;
  label: string;
  description: string;
}

export const BACKGROUND_ANIMATION_OPTIONS: BackgroundAnimationOption[] = [
  { id: 'none', label: 'Aucune', description: 'Arrière-plan statique sans animation' },
  { id: 'starfield', label: 'Ciel étoilé', description: 'Étoiles scintillantes et étoiles filantes' },
  { id: 'halo', label: 'Halo', description: 'Orbes lumineux doux en pulsation' },
  { id: 'aurora', label: 'Aurore', description: 'Rubans d’aurores boréales fluides' },
  { id: 'waves', label: 'Vagues', description: 'Vagues sinusoïdales en défilement' },
  { id: 'grid', label: 'Grille', description: 'Grille perspective lumineuse en mouvement' },
  { id: 'particles', label: 'Réseau / Particules', description: 'Constellation de particules reliées' },
  { id: 'fireflies', label: 'Lucioles', description: 'Points lumineux organiques flottants' },
  { id: 'matrix', label: 'Pluie de caractères', description: 'Cascade de caractères numériques' },
  { id: 'prism', label: 'Prisme', description: 'Faisceaux prismatiques irisés' },
  { id: 'snow', label: 'Neige', description: 'Flocons de neige légers en dérive' },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [isNaN(r) ? 34 : r, isNaN(g) ? 211 : g, isNaN(b) ? 238 : b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [isNaN(r) ? 34 : r, isNaN(g) ? 211 : g, isNaN(b) ? 238 : b];
  }
  return [34, 211, 238];
}

interface BackgroundAnimationProps {
  mode: BackgroundAnimationId;
  opacity?: number;
  color?: string;
  speed?: number;
  density?: number;
}

export const BackgroundAnimation: React.FC<BackgroundAnimationProps> = ({
  mode,
  opacity = 0.75,
  color = '',
  speed = 1,
  density = 1,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const customColorRef = useRef<string>(color);
  const speedRef = useRef<number>(speed);

  useEffect(() => {
    customColorRef.current = color;
  }, [color]);

  useEffect(() => {
    speedRef.current = Math.max(0.2, Math.min(3, speed || 1));
  }, [speed]);

  const clampedDensity = Math.max(0.3, Math.min(2, density || 1));

  useEffect(() => {
    if (!mode || mode === 'none') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resolveRgb = (): { rgb: [number, number, number]; isCustom: boolean } => {
      const custom = (customColorRef.current || '').trim();
      if (custom) {
        return { rgb: hexToRgb(custom), isCustom: true };
      }
      const val = getComputedStyle(document.documentElement)
        .getPropertyValue('--accent-color')
        .trim();
      return { rgb: hexToRgb(val || '#22d3ee'), isCustom: false };
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Scene state initialization scaled by density
    const starCount = Math.max(35, Math.round(140 * clampedDensity));
    const stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.6 + 0.4,
      speed: Math.random() * 0.18 + 0.04,
      phase: Math.random() * Math.PI * 2,
      twinkle: Math.random() * 0.025 + 0.01,
    }));
    let shootingStar: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
    let nextShootAt = performance.now() + 3500;

    const particleCount = Math.max(20, Math.round(65 * clampedDensity));
    const particles = Array.from({ length: particleCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
      r: Math.random() * 1.8 + 1,
    }));

    const fireflyCount = Math.max(15, Math.round(48 * clampedDensity));
    const fireflies = Array.from({ length: fireflyCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      angle: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.45 + 0.18,
      phase: Math.random() * Math.PI * 2,
      r: Math.random() * 2.2 + 1.2,
      warm: Math.random() > 0.35,
    }));

    const flakeCount = Math.max(30, Math.round(110 * clampedDensity));
    const flakes = Array.from({ length: flakeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 2.4 + 0.8,
      vy: Math.random() * 0.9 + 0.35,
      sway: Math.random() * 0.6 + 0.2,
      phase: Math.random() * Math.PI * 2,
      alpha: Math.random() * 0.55 + 0.25,
    }));

    const matrixChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#%&*+=-/:;!?€éèêàçù';
    const fontSize = Math.max(11, Math.min(22, Math.round(16 / Math.sqrt(clampedDensity))));
    let matrixCols = Math.ceil(width / fontSize);
    let matrixDrops = Array.from({ length: matrixCols }, () => Math.random() * -40);
    let lastMatrixTick = 0;

    const handleResize = () => {
      resize();
      matrixCols = Math.ceil(width / fontSize);
      matrixDrops = Array.from({ length: matrixCols }, () => Math.random() * -40);
    };
    window.addEventListener('resize', handleResize);

    let lastTime = performance.now();
    let elapsed = 0;

    const render = (now: number) => {
      rafId = window.requestAnimationFrame(render);
      if (document.visibilityState === 'hidden') {
        lastTime = now;
        return;
      }

      const spd = speedRef.current;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt * spd;

      const { rgb, isCustom } = resolveRgb();
      const [ar, ag, ab] = rgb;

      if (mode === 'matrix') {
        const tickMs = Math.max(16, 48 / spd);
        if (now - lastMatrixTick < tickMs) return;
        lastMatrixTick = now;
        ctx.fillStyle = 'rgba(5, 8, 22, 0.11)';
        ctx.fillRect(0, 0, width, height);
        ctx.font = `${fontSize}px "JetBrains Mono", monospace`;
        for (let i = 0; i < matrixDrops.length; i++) {
          const text = matrixChars[Math.floor(Math.random() * matrixChars.length)];
          const x = i * fontSize;
          const y = matrixDrops[i] * fontSize;
          ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.6)`;
          ctx.fillText(text, x, y);
          if (y > height && Math.random() > 0.975) {
            matrixDrops[i] = 0;
          }
          matrixDrops[i] += 0.85;
        }
        return;
      }

      ctx.clearRect(0, 0, width, height);

      if (mode === 'starfield') {
        for (const s of stars) {
          s.phase += s.twinkle * spd;
          s.x -= s.speed * spd;
          if (s.x < -2) {
            s.x = width + 2;
            s.y = Math.random() * height;
          }
          const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(s.phase));
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fillStyle = isCustom
            ? `rgba(${ar}, ${ag}, ${ab}, ${alpha})`
            : `rgba(226, 232, 240, ${alpha})`;
          ctx.fill();
        }
        if (!shootingStar && now > nextShootAt) {
          shootingStar = {
            x: width * (0.4 + Math.random() * 0.55),
            y: height * (0.05 + Math.random() * 0.35),
            vx: (-11 - Math.random() * 5) * spd,
            vy: (4 + Math.random() * 3) * spd,
            life: 1,
          };
          nextShootAt = now + (5000 + Math.random() * 7000) / Math.max(0.5, spd);
        }
        if (shootingStar) {
          shootingStar.x += shootingStar.vx;
          shootingStar.y += shootingStar.vy;
          shootingStar.life -= 0.025;
          if (shootingStar.life <= 0) {
            shootingStar = null;
          } else {
            const grad = ctx.createLinearGradient(
              shootingStar.x,
              shootingStar.y,
              shootingStar.x - shootingStar.vx * 8,
              shootingStar.y - shootingStar.vy * 8,
            );
            grad.addColorStop(0, `rgba(255,255,255,${shootingStar.life * 0.9})`);
            grad.addColorStop(0.4, `rgba(${ar},${ag},${ab},${shootingStar.life * 0.45})`);
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(shootingStar.x, shootingStar.y);
            ctx.lineTo(shootingStar.x - shootingStar.vx * 8, shootingStar.y - shootingStar.vy * 8);
            ctx.stroke();
          }
        }
      } else if (mode === 'halo') {
        const orbs = [
          {
            x: width * (0.28 + Math.sin(elapsed * 0.22) * 0.16),
            y: height * (0.34 + Math.cos(elapsed * 0.18) * 0.14),
            r: Math.min(width, height) * (0.36 + Math.sin(elapsed * 0.5) * 0.04),
            color: `${ar}, ${ag}, ${ab}`,
            alpha: 0.22,
          },
          {
            x: width * (0.72 + Math.cos(elapsed * 0.19) * 0.14),
            y: height * (0.62 + Math.sin(elapsed * 0.25) * 0.15),
            r: Math.min(width, height) * (0.34 + Math.cos(elapsed * 0.45) * 0.04),
            color: '168, 85, 247',
            alpha: 0.18,
          },
          {
            x: width * (0.5 + Math.sin(elapsed * 0.14 + 2) * 0.2),
            y: height * (0.5 + Math.cos(elapsed * 0.16 + 1) * 0.18),
            r: Math.min(width, height) * 0.28,
            color: '16, 185, 129',
            alpha: 0.14,
          },
        ];
        for (const o of orbs) {
          const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
          g.addColorStop(0, `rgba(${o.color}, ${o.alpha})`);
          g.addColorStop(0.5, `rgba(${o.color}, ${o.alpha * 0.35})`);
          g.addColorStop(1, `rgba(${o.color}, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mode === 'aurora') {
        const bands = [
          { color: `${ar}, ${ag}, ${ab}`, yBase: 0.28, amp: 55, speed: 0.45, alpha: 0.18 },
          { color: '16, 185, 129', yBase: 0.38, amp: 70, speed: 0.32, alpha: 0.15 },
          { color: '192, 132, 252', yBase: 0.48, amp: 60, speed: 0.25, alpha: 0.13 },
        ];
        for (let b = 0; b < bands.length; b++) {
          const band = bands[b];
          ctx.beginPath();
          const baseY = height * band.yBase;
          ctx.moveTo(0, height);
          for (let x = 0; x <= width; x += 24) {
            const y =
              baseY +
              Math.sin(x * 0.0028 + elapsed * band.speed + b * 1.4) * band.amp +
              Math.cos(x * 0.0014 - elapsed * band.speed * 0.7) * (band.amp * 0.5);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(width, height);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, baseY - band.amp * 1.5, 0, baseY + height * 0.45);
          grad.addColorStop(0, `rgba(${band.color}, 0)`);
          grad.addColorStop(0.35, `rgba(${band.color}, ${band.alpha})`);
          grad.addColorStop(1, `rgba(${band.color}, 0)`);
          ctx.fillStyle = grad;
          ctx.fill();
        }
      } else if (mode === 'waves') {
        const layers = [
          { amp: 28, freq: 0.0045, speed: 0.75, y: 0.62, alpha: 0.18, color: `${ar}, ${ag}, ${ab}` },
          { amp: 36, freq: 0.0032, speed: -0.55, y: 0.72, alpha: 0.14, color: '99, 102, 241' },
          { amp: 22, freq: 0.006, speed: 1.05, y: 0.82, alpha: 0.12, color: '16, 185, 129' },
        ];
        for (const l of layers) {
          ctx.beginPath();
          const baseY = height * l.y;
          ctx.moveTo(0, height);
          for (let x = 0; x <= width; x += 12) {
            const y =
              baseY +
              Math.sin(x * l.freq + elapsed * l.speed) * l.amp +
              Math.sin(x * l.freq * 1.8 - elapsed * l.speed * 0.6) * (l.amp * 0.35);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(width, height);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, baseY - l.amp, 0, height);
          grad.addColorStop(0, `rgba(${l.color}, ${l.alpha})`);
          grad.addColorStop(1, `rgba(${l.color}, 0.01)`);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.beginPath();
          for (let x = 0; x <= width; x += 12) {
            const y =
              baseY +
              Math.sin(x * l.freq + elapsed * l.speed) * l.amp +
              Math.sin(x * l.freq * 1.8 - elapsed * l.speed * 0.6) * (l.amp * 0.35);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(${l.color}, ${l.alpha * 2.2})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      } else if (mode === 'grid') {
        const horizon = height * 0.42;
        const speed = (elapsed * 32) % 48;
        ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, 0.16)`;
        ctx.lineWidth = 1;

        // Horizontal perspective lines
        for (let i = 0; i < 20; i++) {
          const progress = (i * 48 + speed) / (20 * 48);
          const y = horizon + Math.pow(progress, 2.2) * (height - horizon);
          ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${0.04 + progress * 0.22})`;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        // Vertical perspective lines
        const cx = width * 0.5;
        const numV = 22;
        for (let i = -numV; i <= numV; i++) {
          const xBottom = cx + i * 95;
          ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, 0.12)`;
          ctx.beginPath();
          ctx.moveTo(cx + i * 16, horizon);
          ctx.lineTo(xBottom, height);
          ctx.stroke();
        }
        // Horizon glow
        const hGrad = ctx.createLinearGradient(0, horizon - 30, 0, horizon + 45);
        hGrad.addColorStop(0, 'rgba(0,0,0,0)');
        hGrad.addColorStop(0.5, `rgba(${ar}, ${ag}, ${ab}, 0.2)`);
        hGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = hGrad;
        ctx.fillRect(0, horizon - 30, width, 75);
      } else if (mode === 'particles') {
        const maxDist = 135 * Math.sqrt(clampedDensity);
        for (const p of particles) {
          p.x += p.vx * spd;
          p.y += p.vy * spd;
          if (p.x < 0 || p.x > width) p.vx *= -1;
          if (p.y < 0 || p.y > height) p.vy *= -1;
        }
        for (let i = 0; i < particles.length; i++) {
          const a = particles[i];
          for (let j = i + 1; j < particles.length; j++) {
            const b = particles[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const d = Math.hypot(dx, dy);
            if (d < maxDist) {
              const alpha = (1 - d / maxDist) * 0.28;
              ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${alpha})`;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }
        for (const p of particles) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.65)`;
          ctx.fill();
        }
      } else if (mode === 'fireflies') {
        for (const f of fireflies) {
          f.angle += (Math.random() - 0.5) * 0.14 * spd;
          f.x += Math.cos(f.angle) * f.speed * spd;
          f.y += Math.sin(f.angle) * f.speed * spd;
          f.phase += 0.03 * spd;
          if (f.x < -10) f.x = width + 10;
          if (f.x > width + 10) f.x = -10;
          if (f.y < -10) f.y = height + 10;
          if (f.y > height + 10) f.y = -10;

          const glow = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(f.phase));
          const col = isCustom ? `${ar}, ${ag}, ${ab}` : f.warm ? '251, 191, 36' : `${ar}, ${ag}, ${ab}`;
          const rad = f.r * 5.5;
          const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
          g.addColorStop(0, `rgba(${col}, ${glow * 0.85})`);
          g.addColorStop(0.4, `rgba(${col}, ${glow * 0.25})`);
          g.addColorStop(1, `rgba(${col}, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mode === 'prism') {
        const cx = width * 0.5;
        const cy = height * 0.5;
        const rayCount = Math.max(4, Math.round(7 * clampedDensity));
        const maxLen = Math.hypot(width, height);
        const palette = [
          '34, 211, 238',
          '99, 102, 241',
          '236, 72, 153',
          '16, 185, 129',
          '245, 158, 11',
          '139, 92, 246',
          `${ar}, ${ag}, ${ab}`,
        ];
        ctx.save();
        ctx.translate(cx, cy);
        for (let i = 0; i < rayCount; i++) {
          const baseAngle = (i / rayCount) * Math.PI * 2 + elapsed * 0.08 * (i % 2 === 0 ? 1 : -0.7);
          const spread = 0.16 + Math.sin(elapsed * 0.4 + i) * 0.04;
          const grad = ctx.createRadialGradient(0, 0, 20, 0, 0, maxLen * 0.65);
          grad.addColorStop(0, `rgba(${palette[i % palette.length]}, 0.16)`);
          grad.addColorStop(0.55, `rgba(${palette[i % palette.length]}, 0.06)`);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, maxLen * 0.65, baseAngle - spread, baseAngle + spread);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else if (mode === 'snow') {
        for (const f of flakes) {
          f.phase += 0.015 * spd;
          f.y += f.vy * spd;
          f.x += Math.sin(f.phase) * f.sway * spd;
          if (f.y > height + 5) {
            f.y = -5;
            f.x = Math.random() * width;
          }
          if (f.x < -5) f.x = width + 5;
          if (f.x > width + 5) f.x = -5;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = isCustom
            ? `rgba(${ar}, ${ag}, ${ab}, ${f.alpha})`
            : `rgba(241, 245, 249, ${f.alpha})`;
          ctx.fill();
        }
      }
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [mode, clampedDensity]);

  if (!mode || mode === 'none') return null;

  const clampedOpacity = Math.max(0.05, Math.min(1, opacity));

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 -z-[5] pointer-events-none transition-opacity duration-200"
      style={{ opacity: clampedOpacity }}
    />
  );
};
