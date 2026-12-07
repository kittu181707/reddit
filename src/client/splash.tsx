import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';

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
      <div className="w-full max-w-sm flex items-center justify-between gap-2 text-xs font-mono tracking-wider uppercase text-[#D4A843]">
        <span className="border border-[#D4A843]/55 px-2.5 py-1 rounded-sm bg-[#091828]/85">
          {caseStr}
        </span>
        <span className="text-[#F5EBD6]/90 truncate">{modLabel}</span>
      </div>

      <div className="flex flex-col items-center gap-3 my-2">
        <div className="vault-frame relative w-36 h-36 rounded-lg p-1.5 overflow-hidden">
          <div className="relative h-full w-full overflow-hidden rounded-md">
            <svg
              viewBox="0 0 120 120"
              className="block w-full h-full"
              role="img"
              aria-label="Animated Vaultline blueprint floor preview"
            >
              <defs>
                <radialGradient id="splash-bg" cx="50%" cy="35%" r="80%">
                  <stop offset="0%" stopColor="#1b2642" />
                  <stop offset="100%" stopColor="#070b15" />
                </radialGradient>
                <linearGradient
                  id="splash-floor-a"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#232f4b" />
                  <stop offset="100%" stopColor="#182238" />
                </linearGradient>
                <linearGradient
                  id="splash-floor-b"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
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
                  x1="60"
                  y1="60"
                  x2="104"
                  y2="60"
                >
                  <stop offset="0%" stopColor="#fde047" stopOpacity="0.38" />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity="0.06" />
                </linearGradient>
                <pattern
                  id="splash-danger"
                  width="5"
                  height="5"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(-45)"
                >
                  <rect width="5" height="5" fill="#ef4444" fillOpacity="0.18" />
                  <rect x="0" y="0" width="2.2" height="5" fill="#f97316" fillOpacity="0.52" />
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

              <rect x="0" y="0" width="120" height="120" fill="url(#splash-bg)" />

              {/* 2.5D Floor plates & danger stripes */}
              {Array.from({ length: 6 }).map((_, y) =>
                Array.from({ length: 6 }).map((__, x) => {
                  const wall =
                    (x === 1 && (y === 2 || y === 3)) ||
                    (x === 3 && y === 0);
                  const danger = (x === 4 || x === 5) && y === 3;
                  return (
                    <g key={`${x}-${y}`}>
                      <rect
                        x={x * 20 + 1}
                        y={y * 20 + 1}
                        width={18}
                        height={18}
                        rx={2}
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
                          rx={2}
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
                            rx={1.5}
                            fill="url(#splash-wall-front)"
                          />
                          <rect
                            x={x * 20 + 1}
                            y={y * 20 - 1.5}
                            width={18}
                            height={15}
                            rx={2}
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

              {/* Frame corners */}
              <g
                fill="none"
                stroke="#d4a843"
                strokeOpacity="0.7"
                strokeWidth="1.4"
                strokeLinecap="round"
              >
                <path d="M4 12 V4 H12" />
                <path d="M108 4 H116 V12" />
                <path d="M4 108 V116 H12" />
                <path d="M108 116 H116 V108" />
              </g>

              {/* Sweeping police flashlight cone */}
              <g className="animate-splash-cone">
                <polygon
                  points="60,55 104,41 104,79 60,65"
                  fill="url(#splash-cone)"
                  stroke="#f97316"
                  strokeOpacity="0.55"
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

              {/* Police Officer Sprite */}
              <g>
                <ellipse cx="60" cy="67" rx="6" ry="2.2" fill="#020617" fillOpacity="0.65" />
                <rect x="55.5" y="57.5" width="9" height="8" rx="2" fill="#1d4ed8" stroke="#0f172a" strokeWidth="0.8" />
                <circle cx="62" cy="60.5" r="1.1" fill="#fbbf24" />
                <circle cx="60" cy="54" r="3.8" fill="#fed7aa" stroke="#0f172a" strokeWidth="0.8" />
                <path d="M55.2 52.5 Q60 48 64.8 52.5 L63.8 54 H56.2 Z" fill="#1d4ed8" stroke="#0f172a" strokeWidth="0.7" />
                <path d="M56 53.5 Q61 55 64 53.5 Z" fill="#090d16" />
                <circle cx="60.8" cy="51.6" r="1" fill="#fbbf24" />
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

              {/* Real Cut Diamond */}
              <g className="animate-glint" filter="url(#splash-glow)">
                <polygon
                  points="55,25 65,25 69,30 51,30"
                  fill="#cffafe"
                  stroke="#ecfeff"
                  strokeWidth="0.8"
                />
                <polygon
                  points="51,30 69,30 60,39"
                  fill="#22d3ee"
                  stroke="#a5f3fc"
                  strokeWidth="0.8"
                />
                <polygon
                  points="56.5,25 63.5,25 64.5,30 55.5,30"
                  fill="#ffffff"
                  fillOpacity="0.55"
                />
              </g>

              {/* Ruby */}
              <g className="animate-glint">
                <polygon
                  points="93,87 99,87 102,91 96,97 90,91"
                  fill="#fb7185"
                  stroke="#ffe4e6"
                  strokeWidth="0.8"
                />
              </g>

              {/* Exit */}
              <g>
                <rect
                  x="93"
                  y="13"
                  width="14"
                  height="14"
                  rx="2.5"
                  fill="#14532d"
                  stroke="#4ade80"
                  strokeWidth="1.4"
                />
                <path
                  d="M97 20 H103 M100 17 L103 20 L100 23"
                  fill="none"
                  stroke="#86efac"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>

              {/* Animated Masked Thief */}
              <g className="animate-splash-thief">
                <ellipse cx="20" cy="107" rx="6" ry="2.2" fill="#020617" fillOpacity="0.7" />
                <ellipse cx="24" cy="100" rx="2.6" ry="3.8" fill="#92400e" stroke="#0f172a" strokeWidth="0.7" />
                <rect x="15.5" y="97.5" width="9" height="8" rx="2" fill="#334155" stroke="#020617" strokeWidth="0.8" />
                <circle cx="20" cy="94" r="3.8" fill="#fde68a" stroke="#090d16" strokeWidth="0.8" />
                <path d="M16.2 93 Q20 88.5 23.8 93 Z" fill="#0f172a" />
                <rect x="16.5" y="92.8" width="7" height="2.4" rx="1" fill="#020617" />
                <circle cx="18.6" cy="94" r="0.7" fill="#ffffff" />
                <circle cx="21.4" cy="94" r="0.7" fill="#ffffff" />
              </g>
            </svg>
            <div className="vault-scan pointer-events-none absolute inset-0" />
          </div>
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-black tracking-wider text-[#F5EBD6]">
            VAULTLINE
          </h1>
          <p className="text-xs font-mono tracking-widest text-[#D4A843] mt-0.5">
            {codename}
          </p>
          <p className="text-xs text-[#F5EBD6]/85 mt-1.5">
            Outsmart police patrols. Steal the diamond.
          </p>
        </div>

        {data?.deadliestYesterdayTrap && (
          <div className="px-3 py-1 rounded-full border border-[#D4A843]/50 bg-[#091828]/90 text-xs font-mono text-[#D4A843]">
            Deadliest trap yesterday: u/{data.deadliestYesterdayTrap.author} (
            {data.deadliestYesterdayTrap.catches} caught)
          </div>
        )}

        {data?.yourTrapReport && (
          <div className="px-3 py-1 rounded-full border border-[#2AA198]/60 bg-[#0B2E36]/80 text-xs font-mono text-[#2AA198]">
            Your F{data.yourTrapReport.floorIndex} trap caught{' '}
            {data.yourTrapReport.catches}/{data.yourTrapReport.attempts} thieves
          </div>
        )}
      </div>

      <div className="w-full max-w-sm flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={(e) => {
            if (typeof window !== 'undefined' && window.self === window.top) {
              window.location.href = './game.html';
              return;
            }
            requestExpandedMode(e.nativeEvent, 'game');
          }}
          className="w-full min-h-[44px] py-3 rounded-md bg-[#D4A843] hover:bg-[#E2B957] active:scale-[0.98] text-[#091828] font-bold tracking-wider uppercase text-sm shadow-md cursor-pointer transition"
        >
          Crack the Vault
        </button>
        <div className="text-xs font-mono text-[#F5EBD6]/80 text-center">
          {statusLine}
          {data && data.streak > 0 ? ` · 🔥 ${data.streak}d streak` : ''}
          {data && data.cumulativeClears > 0 ? ` · ${data.rank}` : ''}
        </div>
        {data?.profile && (
          <div className="w-full rounded-md border border-[#D4A843]/30 bg-[#091828]/80 px-3 py-1.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-[#D4A843]">
                LVL {data.profile.rank.level} ·{' '}
                {data.profile.rank.title.toUpperCase()}
              </span>
              <span className="text-[#2AA198]">
                {data.profile.missions.filter((m) => m.completed).length}/
                {data.profile.missions.length} contracts
              </span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#F5EBD6]/10">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.round(data.profile.rank.progress * 100)}%`,
                  background: data.profile.rank.accent,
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
