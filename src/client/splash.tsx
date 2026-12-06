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
  const codename = data ? data.heist.codename : 'VAULTLINE';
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
        <div className="relative w-36 h-36 rounded-lg border-2 border-[#D4A843]/75 bg-[#091828]/95 p-2 shadow-lg overflow-hidden">
          <svg
            viewBox="0 0 120 120"
            className="w-full h-full"
            role="img"
            aria-label="Animated Vaultline blueprint floor preview"
          >
            <defs>
              <pattern
                id="splash-cone-hatch"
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
                  stroke="#E85D3F"
                  strokeOpacity="0.65"
                  strokeWidth="2"
                />
              </pattern>
            </defs>

            {[20, 40, 60, 80, 100].map((v) => (
              <g key={v}>
                <line
                  x1={v}
                  y1={0}
                  x2={v}
                  y2={120}
                  stroke="#F5EBD6"
                  strokeOpacity="0.12"
                />
                <line
                  x1={0}
                  y1={v}
                  x2={120}
                  y2={v}
                  stroke="#F5EBD6"
                  strokeOpacity="0.12"
                />
              </g>
            ))}

            {/* Sweeping guard vision cone */}
            <g className="animate-splash-cone">
              <polygon
                points="60,55 104,41 104,79 60,65"
                fill="url(#splash-cone-hatch)"
                stroke="#E85D3F"
                strokeOpacity="0.7"
                strokeWidth="1.2"
              />
            </g>

            <line
              x1="41"
              y1="20"
              x2="59"
              y2="20"
              stroke="#E85D3F"
              strokeWidth="2.5"
              strokeDasharray="4 2.5"
            />
            <circle
              cx="60"
              cy="60"
              r="6.5"
              fill="#E85D3F"
              stroke="#F5EBD6"
              strokeWidth="1.5"
            />
            <circle cx="63.5" cy="60" r="2" fill="#091828" />

            <rect
              x="22"
              y="42"
              width="16"
              height="36"
              rx="2"
              fill="#193450"
              stroke="#F5EBD6"
              strokeOpacity="0.55"
            />

            {/* Route path */}
            <path
              d="M20 100 L20 20 L60 20 L60 32"
              fill="none"
              stroke="#2AA198"
              strokeWidth="2"
              strokeDasharray="4 3"
            />

            {/* Glinting Diamond & Bonus Ruby */}
            <polygon
              points="60,24 68,32 60,40 52,32"
              fill="#67E8F9"
              stroke="#F5EBD6"
              strokeWidth="1.5"
              className="animate-glint"
            />
            <polygon
              points="96,86 102,91 100,98 92,98 90,91"
              fill="#FB7185"
              stroke="#F5EBD6"
              strokeWidth="1.2"
              className="animate-glint"
            />

            {/* Exit ring */}
            <circle
              cx="100"
              cy="20"
              r="7"
              fill="none"
              stroke="#D4A843"
              strokeWidth="2.5"
            />

            {/* Animated Thief */}
            <g className="animate-splash-thief">
              <circle
                cx="20"
                cy="100"
                r="7"
                fill="#F5EBD6"
                stroke="#091828"
                strokeWidth="1.5"
              />
              <circle cx="20" cy="100" r="3" fill="#091828" />
            </g>
          </svg>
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
