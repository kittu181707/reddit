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
        // render optimistic shell cleanly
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
  const clearText = data
    ? `${data.stats.totalClears}/${data.stats.totalRuns} escaped today`
    : 'Tap to infiltrate today’s vault';

  return (
    <div className="blueprint-paper flex flex-col items-center justify-between min-h-screen w-full px-4 py-5 text-[#F5EBD6] select-none">
      <div className="w-full max-w-sm flex items-center justify-between text-[11px] font-mono tracking-widest uppercase text-[#D4A843]">
        <span className="border border-[#D4A843]/50 px-2 py-0.5 rounded-sm bg-[#091828]/80">
          {caseStr}
        </span>
        <span className="text-[#F5EBD6]/85">{modLabel}</span>
      </div>

      <div className="flex flex-col items-center gap-3 my-2">
        <div className="relative w-32 h-32 rounded-lg border-2 border-[#D4A843]/70 bg-[#091828]/90 p-2 shadow-lg">
          <svg
            viewBox="0 0 120 120"
            className="w-full h-full"
            role="img"
            aria-label="Vaultline blueprint floor preview"
          >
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
            <polygon
              points="60,55 100,43 100,77 60,65"
              fill="#E85D3F"
              fillOpacity="0.28"
              stroke="#E85D3F"
              strokeOpacity="0.6"
              strokeWidth="1"
            />
            <line
              x1="41"
              y1="20"
              x2="59"
              y2="20"
              stroke="#E85D3F"
              strokeWidth="2.5"
              strokeDasharray="4 2.5"
            />
            <circle cx="60" cy="60" r="6.5" fill="#E85D3F" stroke="#F5EBD6" strokeWidth="1.5" />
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
            <polygon
              points="60,24 68,32 60,40 52,32"
              fill="#67E8F9"
              stroke="#F5EBD6"
              strokeWidth="1.5"
            />
            <circle cx="20" cy="100" r="7" fill="#F5EBD6" />
            <circle
              cx="100"
              cy="20"
              r="7"
              fill="none"
              stroke="#D4A843"
              strokeWidth="2.5"
            />
            <path
              d="M20 100 L20 20 L60 20 L60 32"
              fill="none"
              stroke="#2AA198"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
          </svg>
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-black tracking-wider text-[#F5EBD6]">
            VAULTLINE
          </h1>
          <p className="text-xs font-mono tracking-widest text-[#D4A843] mt-0.5">
            {codename}
          </p>
          <p className="text-xs text-[#F5EBD6]/80 mt-2">
            Tap to step. Dodge guard beams. Grab the diamond.
          </p>
        </div>
      </div>

      <div className="w-full max-w-sm flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          className="w-full py-3 rounded-md bg-[#D4A843] hover:bg-[#E2B957] active:scale-[0.98] text-[#091828] font-bold tracking-wider uppercase text-sm shadow-md cursor-pointer transition"
        >
          Crack the Vault
        </button>
        <div className="text-[11px] font-mono text-[#F5EBD6]/75">
          {clearText}
          {data && data.streak > 0 ? ` · ${data.streak}d streak` : ''}
        </div>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
