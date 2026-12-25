'use client';

/**
 * The drawn idle backgrounds (#1113): the weather sky, slow colours and the
 * season. Each is a CSS gradient with particles on one canvas over it. On a
 * screen that runs lighter there are fewer particles, and at minimal none and
 * the colours hold still, the way fireworks fall back to a fade.
 */
import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  gradientAt, partOfDay, particleCount, particleScale, seasonAt, seasonParticles, weatherSky,
  type Condition, type Particle,
} from '@/lib/ambient';
import { usePerformanceLevel } from '@/lib/hooks/usePerformanceMode';
import { useWeather } from '@/lib/hooks/useWeather';

export type AmbientLook = 'weather' | 'gradient' | 'seasons';

export function isAmbientLook(look: string): look is AmbientLook {
  return look === 'weather' || look === 'gradient' || look === 'seasons';
}

/** The time, again each minute, so the colours follow the day. */
function useMinute(fixed?: Date): Date {
  const [now, setNow] = useState(() => fixed ?? new Date());
  useEffect(() => {
    if (fixed) return;
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, [fixed]);
  return fixed ?? now;
}

export function AmbientBackdrop({ look, night, lat, now: fixedNow }: {
  look: AmbientLook;
  night: boolean;
  lat: number;
  /** Tests pass a fixed clock. */
  now?: Date;
}) {
  const level = usePerformanceLevel();
  const now = useMinute(fixedNow);
  const { data: weather } = useWeather({ enabled: look === 'weather', refreshInterval: 15 * 60 * 1000 });

  let top: string;
  let bottom: string;
  let particle: Particle | null = null;
  let clouds = 0;
  let lightning = false;
  if (look === 'weather') {
    const sky = weatherSky(weather?.current.condition as Condition | undefined, partOfDay(now, weather?.sunrise, weather?.sunset));
    ({ top, bottom, clouds, lightning } = sky);
    particle = sky.falling;
  } else if (look === 'seasons') {
    const s = seasonParticles(seasonAt(now, lat), night);
    ({ top, bottom, particle } = s);
  } else {
    [top, bottom] = gradientAt(now);
  }
  const still = level === 'minimal';

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-ambient={look} data-ambient-particle={particle ?? undefined}>
      <div
        className="absolute inset-0"
        style={{ background: `linear-gradient(to bottom, ${top}, ${bottom})`, transition: 'background 60s linear' }}
      />
      {look === 'gradient' && !still && (
        // A second field, drifting slowly over the first.
        <div
          className="absolute -inset-1/4 opacity-60 motion-safe:animate-[ambient-drift_90s_ease-in-out_infinite_alternate]"
          style={{ background: `radial-gradient(40% 40% at 30% 40%, ${bottom}, transparent), radial-gradient(35% 35% at 70% 65%, ${top}, transparent)` }}
        />
      )}
      {clouds > 0 && <Clouds count={clouds} grey={particle !== null || clouds > 3} still={still} />}
      {lightning && !still && <div className="absolute inset-0 bg-white opacity-0 motion-safe:animate-[ambient-flash_11s_linear_infinite]" />}
      {particle && <Particles kind={particle} count={particleCount(particle, level)} />}
      <style>{`
        @keyframes ambient-drift { from { transform: translate(-6%, -4%) rotate(0deg); } to { transform: translate(6%, 4%) rotate(8deg); } }
        @keyframes ambient-cloud { from { transform: translateX(-40vw); } to { transform: translateX(140vw); } }
        @keyframes ambient-flash { 0%, 96%, 100% { opacity: 0; } 97% { opacity: 0.35; } 98% { opacity: 0; } 99% { opacity: 0.2; } }
      `}</style>
    </div>
  );
}

function Clouds({ count, grey, still }: { count: number; grey: boolean; still: boolean }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          data-ambient-cloud
          className="absolute rounded-full blur-2xl"
          style={{
            top: `${5 + ((i * 37) % 45)}%`,
            left: still ? `${(i * 29) % 90}%` : 0,
            width: `${22 + ((i * 13) % 18)}vw`,
            height: `${8 + ((i * 7) % 6)}vw`,
            background: grey ? 'rgb(200 205 212 / 0.55)' : 'rgb(255 255 255 / 0.7)',
            animation: still ? undefined : `ambient-cloud ${160 + i * 35}s linear ${-i * 47}s infinite`,
          }}
        />
      ))}
    </>
  );
}

type Dot = { x: number; y: number; vx: number; vy: number; r: number; phase: number };

const COLOR: Record<Particle, string> = {
  rain: 'rgb(210 225 245 / 0.55)',
  snow: 'rgb(255 255 255 / 0.85)',
  fireflies: 'rgb(255 236 140 / 0.9)',
  leaves: 'rgb(214 120 50 / 0.85)',
  blossom: 'rgb(255 205 220 / 0.9)',
};

/** One canvas of falling or floating particles, drawn at the screen's frame rate. */
function Particles({ kind, count }: { kind: Particle; count: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || count === 0) return;
    const resize = () => { canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight; };
    resize();
    window.addEventListener('resize', resize);
    const W = () => canvas.width;
    const H = () => canvas.height;
    const make = (anyY: boolean): Dot => ({
      x: Math.random() * W(),
      y: anyY ? Math.random() * H() : -10 * particleScale(W(), H()),
      vx: kind === 'leaves' ? 0.4 + Math.random() * 0.6 : kind === 'fireflies' ? (Math.random() - 0.5) * 0.3 : (Math.random() - 0.5) * 0.4,
      vy: kind === 'rain' ? 9 + Math.random() * 5 : kind === 'fireflies' ? (Math.random() - 0.5) * 0.3 : 0.5 + Math.random() * 0.9,
      r: kind === 'rain' ? 1 : kind === 'leaves' ? 4 + Math.random() * 3 : 1.5 + Math.random() * 2.5,
      phase: Math.random() * Math.PI * 2,
    });
    const dots = Array.from({ length: count }, () => make(true));
    let frame = 0;
    let raf = 0;
    const draw = () => {
      frame++;
      ctx.clearRect(0, 0, W(), H());
      ctx.fillStyle = COLOR[kind];
      ctx.strokeStyle = COLOR[kind];
      const scale = particleScale(W(), H());
      const edge = 10 * scale;
      ctx.lineWidth = scale;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i]!;
        d.x += scale * (d.vx + (kind === 'snow' || kind === 'blossom' ? Math.sin(frame / 60 + d.phase) * 0.3 : 0));
        d.y += scale * d.vy;
        if (kind === 'fireflies') {
          if (d.x < 0 || d.x > W()) d.vx = -d.vx;
          if (d.y < H() * 0.3 || d.y > H()) d.vy = -d.vy;
          ctx.globalAlpha = 0.25 + 0.75 * Math.max(0, Math.sin(frame / 40 + d.phase));
        } else if (d.y > H() + edge || d.x > W() + edge) {
          dots[i] = make(false);
          continue;
        }
        ctx.beginPath();
        if (kind === 'rain') {
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - scale, d.y - 12 * scale);
          ctx.stroke();
        } else if (kind === 'leaves') {
          ctx.ellipse(d.x, d.y, d.r * scale, (d.r * scale) / 2, frame / 50 + d.phase, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.arc(d.x, d.y, d.r * scale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, [kind, count]);
  if (count === 0) return null;
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" data-ambient-particles={count} />;
}
