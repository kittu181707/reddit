import './index.css';
import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { CommunityInit } from '../shared/community';
import { HeistCharacter, PixelSprite } from './components/PixelSprites';
import { DIAMOND_GRID, DIAMOND_PALETTE } from './components/pixelData';
import { installStaticDemo, isStaticDemo } from './staticDemo';

installStaticDemo();

export const Splash = () => {
  const demo = isStaticDemo();
  const demoLink = `./game.html${
    new URLSearchParams(window.location.search).get('demo') === '1'
      ? '?demo=1'
      : ''
  }`;
  const [data, setData] = useState<CommunityInit | null>(null);
  useEffect(() => {
    let active = true;
    fetch('/api/init')
      .then(async (response) => {
        if (response.ok) {
          const value: CommunityInit = await response.json();
          if (active && value.type === 'community-init') setData(value);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="blueprint-paper flex min-h-screen flex-col items-center justify-between gap-2 px-4 py-4 text-[#f5ebd6]">
      <div className="flex w-full max-w-md justify-between font-mono text-[8px] text-[#d4a843]">
        <span>COMMUNITY HEISTS</span>
        <span>{data?.competition.id ?? 'DAILY · UTC'}</span>
      </div>
      <div className="flex flex-col items-center gap-3">
        <div className="pixel-frame w-40 p-1">
          <svg
            viewBox="0 0 128 128"
            className="w-full bg-[#080c14]"
            shapeRendering="crispEdges"
            role="img"
            aria-label="Vaultline 8 by 8 heist preview"
          >
            {Array.from({ length: 64 }, (_, i) => (
              <rect
                key={i}
                x={(i % 8) * 16 + 1}
                y={Math.floor(i / 8) * 16 + 1}
                width="14"
                height="14"
                fill="#172436"
              />
            ))}
            {[
              { x: 2, y: 2 },
              { x: 2, y: 3 },
              { x: 2, y: 4 },
              { x: 5, y: 5 },
              { x: 6, y: 5 },
            ].map((p) => (
              <g key={`${p.x}-${p.y}`}>
                <rect
                  x={p.x * 16}
                  y={p.y * 16}
                  width="16"
                  height="16"
                  fill="#415269"
                />
                <rect
                  x={p.x * 16}
                  y={p.y * 16 + 12}
                  width="16"
                  height="4"
                  fill="#1a2737"
                />
              </g>
            ))}
            <HeistCharacter kind="cop" facing="E" cx={65} cy={67} px={0.65} />
            <HeistCharacter
              kind="thief"
              facing="N"
              cx={22}
              cy={105}
              px={0.65}
            />
            <PixelSprite
              grid={DIAMOND_GRID}
              palette={DIAMOND_PALETTE}
              cx={103}
              cy={27}
              px={0.9}
            />
            <rect
              x="4"
              y="4"
              width="14"
              height="14"
              fill="#153c30"
              stroke="#86efac"
              strokeWidth="2"
            />
            <path
              d="M8 11 H14 M11 8 L14 11 L11 14"
              fill="none"
              stroke="#bbf7d0"
            />
          </svg>
        </div>
        <div className="text-center">
          <h1 className="px-title text-2xl text-[#e6c46e]">VAULTLINE</h1>
          <p className="mt-2 text-[15px] leading-snug">
            Build your vault. Challenge the community.
            <br />
            Steal the diamond.
          </p>
          <p className="mt-2 font-mono text-[8px] text-[#92abbd]">
            8×8 VAULTS · ONE SHOT · MIDNIGHT REVEAL
          </p>
        </div>
      </div>
      <div className="w-full max-w-md">
        {demo ? (
          <a
            className="px-btn px-btn--gold flex min-h-[46px] w-full items-center justify-center text-[11px]"
            href={demoLink}
          >
            Enter the vaults
          </a>
        ) : (
          <button
            type="button"
            className="px-btn px-btn--gold min-h-[46px] w-full text-[11px]"
            onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
          >
            Enter the vaults
          </button>
        )}
        <p className="mt-2 text-center text-xs text-[#a8b8cc]">
          {data?.publishedToday
            ? 'Your vault is live. Find your next heist.'
            : 'Prove your escape. Let the community try.'}
        </p>
        {demo && (
          <p className="mt-1 text-center font-mono text-[8px] text-[#2dd4bf]">
            PLAYABLE DEMO · PROGRESS SAVED IN THIS BROWSER
          </p>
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
