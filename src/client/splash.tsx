import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import {
  PixelSprite,
  PixelFlame,
  HeistCharacter,
} from './components/PixelSprites';
import {
  DIAMOND_GRID,
  DIAMOND_PALETTE,
  RUBY_GRID,
  RUBY_PALETTE,
} from './components/pixelData';

export const Splash = () => {
  const [data, setData] = useState<InitResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/init')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: unknown) => {
        if (!active || !json || typeof json !== 'object') return;
        if ('type' in json && json.type === 'init') {
          setData(json as InitResponse);
        }
      })
      .catch(() => {
        // render clean shell without invented stats
      });
    return () => {
      active = false;
    };
  }, []);

  const caseStr = data
    ? `CASE #${String(data.heist.caseNumber).padStart(3, '0')}`
    : 'DAILY HEIST';
  const codename = data ? data.heist.codename : 'DAILY VAULT';
  const modLabel = data ? data.heist.modifier.label : 'Blueprint Noir';

  const statusLine =
    data && data.stats.totalRuns >= 5
      ? `${data.stats.totalClears}/${data.stats.totalRuns} escaped today`
      : 'Be one of the first thieves on today’s case';

  return (
    <div className="blueprint-paper flex flex-col items-center justify-between min-h-screen w-full px-4 py-4 text-[#F5EBD6] select-none">
      <div className="w-full max-w-md flex items-center justify-between gap-2 text-[9px] font-mono uppercase text-[#D4A843]">
        <span className="border-2 border-[#fbbf24]/70 px-2 py-1 bg-[#090e1c]/90 shadow-[0_2px_0_#03060c]">
          {caseStr}
        </span>
        <span className="text-[#F5EBD6]/90 truncate">{modLabel}</span>
      </div>

      <div className="flex flex-col items-center gap-3 my-2">
        <div className="pixel-frame relative w-48 h-48 sm:w-56 sm:h-56 p-1 overflow-hidden">
          <div className="relative h-full w-full overflow-hidden bg-[#080d1a]">
            <svg
              viewBox="0 0 120 120"
              className="block w-full h-full"
              shapeRendering="crispEdges"
              role="img"
              aria-label="Animated Vaultline pixel heist preview"
            >
              <defs>
                <radialGradient id="splash-bg" cx="50%" cy="35%" r="80%">
                  <stop offset="0%" stopColor="#1b2642" />
                  <stop offset="100%" stopColor="#070b15" />
                </radialGradient>
                <linearGradient id="splash-floor-a" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#232f4b" />
                  <stop offset="100%" stopColor="#182238" />
                </linearGradient>
                <linearGradient id="splash-floor-b" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1d2842" />
                  <stop offset="100%" stopColor="#141d31" />
                </linearGradient>
                <linearGradient
                  id="splash-wall-top"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#465c7d" />
                  <stop offset="100%" stopColor="#2b3d59" />
                </linearGradient>
                <linearGradient
                  id="splash-wall-front"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#223047" />
                  <stop offset="100%" stopColor="#131c2e" />
                </linearGradient>
                <linearGradient
                  id="splash-cone"
                  gradientUnits="userSpaceOnUse"
                  x1="70"
                  y1="64"
                  x2="104"
                  y2="60"
                >
                  <stop offset="0%" stopColor="#fff7d6" stopOpacity="0.75" />
                  <stop offset="40%" stopColor="#ffe3a1" stopOpacity="0.42" />
                  <stop offset="100%" stopColor="#ffc76e" stopOpacity="0.12" />
                </linearGradient>
                <pattern
                  id="splash-danger"
                  width="5"
                  height="5"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(-45)"
                >
                  <rect
                    width="5"
                    height="5"
                    fill="#ef4444"
                    fillOpacity="0.18"
                  />
                  <rect
                    x="0"
                    y="0"
                    width="2.2"
                    height="5"
                    fill="#f97316"
                    fillOpacity="0.52"
                  />
                </pattern>
                <filter
                  id="splash-glow"
                  x="-80%"
                  y="-80%"
                  width="260%"
                  height="260%"
                >
                  <feGaussianBlur stdDeviation="2.4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <rect
                x="0"
                y="0"
                width="120"
                height="120"
                fill="url(#splash-bg)"
              />

              {/* 2.5D Floor plates & danger stripes */}
              {Array.from({ length: 6 }).map((_, y) =>
                Array.from({ length: 6 }).map((__, x) => {
                  const wall =
                    (x === 1 && (y === 2 || y === 3)) || (x === 3 && y === 0);
                  const danger = (x === 4 || x === 5) && y === 3;
                  return (
                    <g key={`${x}-${y}`}>
                      <rect
                        x={x * 20 + 1}
                        y={y * 20 + 1}
                        width={18}
                        height={18}
                        rx={0}
                        fill={`url(#splash-floor-${(x + y) % 2 === 0 ? 'a' : 'b'})`}
                        stroke="#33456b"
                        strokeOpacity="0.5"
                        strokeWidth="0.6"
                      />
                      {danger && (
                        <rect
                          x={x * 20 + 1}
                          y={y * 20 + 1}
                          width={18}
                          height={18}
                          rx={0}
                          fill="url(#splash-danger)"
                          stroke="#ef4444"
                          strokeOpacity="0.6"
                          strokeWidth="0.6"
                        />
                      )}
                      {wall && (
                        <>
                          <rect
                            x={x * 20 + 1}
                            y={y * 20 + 13}
                            width={18}
                            height={6}
                            rx={0}
                            fill="url(#splash-wall-front)"
                          />
                          <rect
                            x={x * 20 + 1}
                            y={y * 20 - 1.5}
                            width={18}
                            height={15}
                            rx={0}
                            fill="url(#splash-wall-top)"
                            stroke="#64748b"
                            strokeWidth="0.6"
                          />
                        </>
                      )}
                    </g>
                  );
                })
              )}

              <rect
                width="120"
                height="120"
                fill="#020712"
                fillOpacity="0.14"
              />

              {/* Frame corners */}
              <g
                fill="none"
                stroke="#d4a843"
                strokeOpacity="0.7"
                strokeWidth="1.4"
                strokeLinecap="square"
              >
                <path d="M4 12 V4 H12" />
                <path d="M108 4 H116 V12" />
                <path d="M4 108 V116 H12" />
                <path d="M108 116 H116 V108" />
              </g>

              {/* Torch beam stays attached to the cop's hand. */}
              <g className="animate-vision-breathe">
                <polygon
                  points="70,62 116,42 116,78 70,66"
                  fill="url(#splash-cone)"
                  stroke="#ffe3a1"
                  strokeOpacity="0.35"
                  strokeWidth="0.8"
                />
              </g>

              {/* Laser */}
              <line
                x1="41"
                y1="20"
                x2="59"
                y2="20"
                stroke="#ef4444"
                strokeWidth="2"
                strokeDasharray="4 2.5"
              />
              <circle cx="41" cy="20" r="1.6" fill="#d4a843" />
              <circle cx="59" cy="20" r="1.6" fill="#d4a843" />

              {/* Police Officer Pixel Sprite */}
              <g>
                <rect
                  x="55"
                  y="66"
                  width="10"
                  height="3"
                  fill="#040711"
                  fillOpacity="0.7"
                />
                <HeistCharacter
                  kind="cop"
                  facing="E"
                  cx={60}
                  cy={60}
                  px={0.7}
                />
              </g>

              {/* Route path */}
              <path
                d="M20 100 L20 20 L60 20 L60 32"
                fill="none"
                stroke="#67e8f9"
                strokeWidth="1.5"
                strokeDasharray="3 2.5"
                strokeOpacity="0.85"
              />

              {/* Pixel Cut Diamond */}
              <g className="animate-glint">
                <PixelSprite
                  grid={DIAMOND_GRID}
                  palette={DIAMOND_PALETTE}
                  cx={60}
                  cy={32}
                  px={1.1}
                />
              </g>

              {/* Pixel Ruby */}
              <g className="animate-glint">
                <PixelSprite
                  grid={RUBY_GRID}
                  palette={RUBY_PALETTE}
                  cx={96}
                  cy={92}
                  px={1.1}
                />
              </g>

              {/* Exit */}
              <g>
                <rect
                  x="93"
                  y="13"
                  width="14"
                  height="14"
                  fill="#14532d"
                  stroke="#4ade80"
                  strokeWidth="1.4"
                />
                <path
                  d="M97 20 H103 M100 17 L103 20 L100 23"
                  fill="none"
                  stroke="#86efac"
                  strokeWidth="1.2"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                />
              </g>

              {/* Animated Pixel Thief */}
              <g className="animate-splash-thief">
                <rect
                  x="15"
                  y="106"
                  width="10"
                  height="3"
                  fill="#040711"
                  fillOpacity="0.7"
                />
                <HeistCharacter
                  kind="thief"
                  facing="N"
                  cx={20}
                  cy={100}
                  px={0.7}
                />
              </g>
            </svg>
          </div>
        </div>

        <div className="text-center">
          <h1 className="px-title text-2xl font-bold text-[#F5EBD6]">
            VAULTLINE
          </h1>
          <p className="mt-1 font-mono text-[10px] tracking-widest text-[#D4A843]">
            {codename}
          </p>
          <p className="mt-1.5 text-[12px] leading-snug text-[#F5EBD6]/80">
            Outsmart police patrols. Steal the diamond.
          </p>
        </div>

        {data?.deadliestYesterdayTrap && (
          <div className="border-2 border-[#a67c2a] bg-[#091828]/90 px-2.5 py-1 font-mono text-[8px] leading-relaxed text-[#D4A843] shadow-[0_2px_0_#03060c]">
            Deadliest trap yesterday: u/{data.deadliestYesterdayTrap.author} (
            {data.deadliestYesterdayTrap.catches} caught)
          </div>
        )}

        {data?.yourTrapReport && (
          <div className="border-2 border-[#1f6d68] bg-[#0B2E36]/80 px-2.5 py-1 font-mono text-[8px] leading-relaxed text-[#2AA198] shadow-[0_2px_0_#03060c]">
            Your F{data.yourTrapReport.floorIndex} trap caught{' '}
            {data.yourTrapReport.catches}/{data.yourTrapReport.attempts} thieves
          </div>
        )}
      </div>

      <div className="w-full max-w-md flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={(e) => {
            if (typeof window !== 'undefined' && window.self === window.top) {
              window.location.href = './game.html';
              return;
            }
            requestExpandedMode(e.nativeEvent, 'game');
          }}
          className="px-btn px-btn--gold w-full min-h-[46px] py-3 text-sm font-bold tracking-wider"
        >
          Crack the Vault
        </button>
        <div className="flex flex-wrap items-center justify-center gap-1 font-mono text-[8px] leading-relaxed text-[#F5EBD6]/70 text-center">
          <span>{statusLine}</span>
          {data && data.streak > 0 && (
            <span className="flex items-center gap-1">
              · <PixelFlame size={8} /> {data.streak}d streak
            </span>
          )}
          {data && data.cumulativeClears > 0 && <span>· {data.rank}</span>}
        </div>
        {data?.profile && (
          <div className="px-panel w-full px-3 py-1.5">
            <div className="flex items-center justify-between font-mono text-[8px]">
              <span className="text-[#D4A843]">
                LVL {data.profile.rank.level} ·{' '}
                {data.profile.rank.title.toUpperCase()}
              </span>
              <span className="text-[#2AA198]">
                {data.profile.missions.filter((m) => m.completed).length}/
                {data.profile.missions.length} contracts
              </span>
            </div>
            <div className="px-bar mt-1.5">
              <span
                style={{
                  width: `${Math.round(data.profile.rank.progress * 100)}%`,
                  backgroundColor: data.profile.rank.accent,
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
