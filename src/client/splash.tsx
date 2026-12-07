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
                <radialGradient id="splash-bg" cx="50%" cy="40%" r="75%">
                  <stop offset="0%" stopColor="#17344e" />
                  <stop offset="100%" stopColor="#071423" />
                </radialGradient>
                <linearGradient
                  id="splash-floor-a"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#17344e" />
                  <stop offset="100%" stopColor="#0d2033" />
                </linearGradient>
                <linearGradient
                  id="splash-floor-b"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#142e46" />
                  <stop offset="100%" stopColor="#0b1d2f" />
                </linearGradient>
                <linearGradient
                  id="splash-wall"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#31536f" />
                  <stop offset="100%" stopColor="#10263c" />
                </linearGradient>
                <radialGradient
                  id="splash-guard"
                  cx="35%"
                  cy="30%"
                  r="80%"
                >
                  <stop offset="0%" stopColor="#fdba74" />
                  <stop offset="45%" stopColor="#e85d3f" />
                  <stop offset="100%" stopColor="#991b1b" />
                </radialGradient>
                <linearGradient
                  id="splash-player"
                  x1="0"
                  y1="0"
                  x2="1"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#fff8e7" />
                  <stop offset="55%" stopColor="#f0d48a" />
                  <stop offset="100%" stopColor="#c79b35" />
                </linearGradient>
                <linearGradient
                  id="splash-cone"
                  gradientUnits="userSpaceOnUse"
                  x1="60"
                  y1="60"
                  x2="104"
                  y2="60"
                >
                  <stop offset="0%" stopColor="#f97316" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#e85d3f" stopOpacity="0.05" />
                </linearGradient>
                <pattern
                  id="splash-hatch"
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="6"
                    stroke="#f5ebd6"
                    strokeOpacity="0.2"
                    strokeWidth="1.6"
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

              <rect x="0" y="0" width="120" height="120" fill="url(#splash-bg)" />

              {/* Floor plates */}
              {Array.from({ length: 6 }).map((_, y) =>
                Array.from({ length: 6 }).map((__, x) => {
                  const wall =
                    (x === 1 && (y === 2 || y === 3)) ||
                    (x === 3 && y === 0);
                  return (
                    <g key={`${x}-${y}`}>
                      <rect
                        x={x * 20 + 1}
                        y={y * 20 + 1}
                        width={18}
                        height={18}
                        rx={2}
                        fill={
                          wall
                            ? 'url(#splash-wall)'
                            : `url(#splash-floor-${(x + y) % 2 === 0 ? 'a' : 'b'})`
                        }
                        stroke={wall ? '#41637f' : '#2c4b68'}
                        strokeOpacity={wall ? 0.6 : 0.4}
                        strokeWidth="0.6"
                      />
                      {wall && (
                        <rect
                          x={x * 20 + 1}
                          y={y * 20 + 1}
                          width={18}
                          height={18}
                          rx={2}
                          fill="url(#splash-hatch)"
                        />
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

              {/* Sweeping guard vision cone */}
              <g className="animate-splash-cone">
                <polygon
                  points="60,55 104,41 104,79 60,65"
                  fill="url(#splash-cone)"
                  stroke="#e85d3f"
                  strokeOpacity="0.6"
                  strokeWidth="0.9"
                />
                <line
                  x1="60"
                  y1="60"
                  x2="100"
                  y2="60"
                  stroke="#f97316"
                  strokeOpacity="0.25"
                  strokeWidth="0.8"
                  strokeDasharray="3 3"
                />
              </g>

              {/* Laser */}
              <line
                x1="41"
                y1="20"
                x2="59"
                y2="20"
                stroke="#e85d3f"
                strokeWidth="2"
                strokeDasharray="4 2.5"
              />
              <circle cx="41" cy="20" r="1.6" fill="#d4a843" />
              <circle cx="59" cy="20" r="1.6" fill="#d4a843" />

              {/* Guard */}
              <circle
                cx="60"
                cy="60"
                r="8.5"
                fill="#e85d3f"
                fillOpacity="0.16"
                className="animate-halo"
              />
              <circle
                cx="60"
                cy="60"
                r="6.5"
                fill="url(#splash-guard)"
                stroke="#f5ebd6"
                strokeWidth="1.2"
              />
              <circle cx="63.5" cy="60" r="2" fill="#091828" />
              <circle cx="63.8" cy="59.6" r="0.7" fill="#fca5a5" />

              {/* Route path */}
              <path
                d="M20 100 L20 20 L60 20 L60 32"
                fill="none"
                stroke="#2aa198"
                strokeWidth="1.6"
                strokeDasharray="3 2.5"
                strokeOpacity="0.85"
              />

              {/* Diamond */}
              <g className="animate-glint">
                <polygon
                  points="60,24 68,32 60,40 52,32"
                  fill="#67e8f9"
                  stroke="#f5ebd6"
                  strokeWidth="1.2"
                  filter="url(#splash-glow)"
                />
                <polygon
                  points="60,24 63,32 57,32"
                  fill="#ecfeff"
                  fillOpacity="0.6"
                />
              </g>

              {/* Ruby */}
              <g className="animate-glint">
                <polygon
                  points="96,86 102,91 100,98 92,98 90,91"
                  fill="#fb7185"
                  stroke="#f5ebd6"
                  strokeWidth="1"
                />
                <polygon
                  points="96,86 99,91 93,91"
                  fill="#ffe4e6"
                  fillOpacity="0.55"
                />
              </g>

              {/* Exit */}
              <g>
                <circle
                  cx="100"
                  cy="20"
                  r="7"
                  fill="none"
                  stroke="#d4a843"
                  strokeWidth="2"
                  strokeDasharray="3 2"
                />
                <path
                  d="M97 20 H103 M100 17 L103 20 L100 23"
                  fill="none"
                  stroke="#d4a843"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>

              {/* Animated Thief */}
              <g className="animate-splash-thief">
                <circle cx="20" cy="100" r="8" fill="#d4a843" fillOpacity="0.18" />
                <circle
                  cx="20"
                  cy="100"
                  r="7"
                  fill="url(#splash-player)"
                  stroke="#091828"
                  strokeWidth="1.2"
                />
                <path
                  d="M13 102 Q12 92 20 91 Q28 92 27 102 Q20 104 13 102 Z"
                  fill="#091828"
                  fillOpacity="0.94"
                />
                <circle cx="17.5" cy="98.5" r="0.9" fill="#f5ebd6" />
                <circle cx="22.5" cy="98.5" r="0.9" fill="#f5ebd6" />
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
            Tap to step. Dodge guard beams. Grab the diamond.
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
