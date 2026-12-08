import './index.css';
import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/raceApi';
import { VaultPreview } from './components/VaultPreview';
import { installStaticDemo, isStaticDemo } from './staticDemo';

installStaticDemo();

export const Splash = () => {
  const demo = isStaticDemo();
  const demoLink = `./game.html${
    new URLSearchParams(window.location.search).get('demo') === '1'
      ? '?demo=1'
      : ''
  }`;
  const [data, setData] = useState<InitResponse | null>(null);
  useEffect(() => {
    let active = true;
    fetch('/api/init')
      .then(async (response) => {
        if (!response.ok) return;
        const value: InitResponse = await response.json();
        if (active && value.type === 'vaultline-init') setData(value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="blueprint-paper flex min-h-screen flex-col items-center justify-between gap-3 px-4 py-4 text-[#f5ebd6]">
      <div className="flex w-full max-w-md justify-between font-mono text-xs text-[#d4a843]">
        <span>DAILY VAULT RACE</span>
        <span>
          {data
            ? `CASE #${String(data.vault.caseNumber).padStart(3, '0')}`
            : '00:00 UTC'}
        </span>
      </div>
      <div className="flex w-full max-w-md flex-col items-center gap-3">
        <div className="pixel-frame w-44 p-1">
          {data ? (
            <VaultPreview layout={data.vault.layout} />
          ) : (
            <div className="aspect-square w-full bg-[#080c14]" />
          )}
        </div>
        <div className="text-center">
          <h1 className="px-title text-3xl text-[#e6c46e]">VAULTLINE</h1>
          <p className="mt-2 text-base leading-snug">
            Crack today’s vault faster than anyone.
            <br />
            Then build one nobody else can crack.
          </p>
          {data && (
            <p className="mt-2 font-mono text-sm text-[#99f6e4]">
              {data.vault.difficulty} · PAR {data.vault.par} ·{' '}
              {data.vault.title}
            </p>
          )}
          <p className="mt-1 font-mono text-xs text-[#92abbd]">
            ONE 8×8 VAULT · NEW AT 00:00 UTC
          </p>
        </div>
      </div>
      <div className="w-full max-w-md">
        {demo ? (
          <a
            className="px-btn px-btn--gold flex min-h-[50px] w-full items-center justify-center text-sm"
            href={demoLink}
          >
            Crack the vault
          </a>
        ) : (
          <button
            type="button"
            className="px-btn px-btn--gold min-h-[50px] w-full text-sm"
            onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
          >
            Crack the vault
          </button>
        )}
        <p className="mt-2 text-center text-sm leading-snug text-[#a8b8cc]">
          {data?.payoff ?? 'No verified cracks yet. Be the first.'}
        </p>
        {demo && (
          <p className="mt-1 text-center font-mono text-xs text-[#2dd4bf]">
            PLAYABLE DEMO · LOCAL SESSION ONLY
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
