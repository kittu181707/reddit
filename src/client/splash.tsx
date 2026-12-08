import './index.css';
import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { SplashResponse } from '../shared/raceApi';
import { VaultScene } from './components/VaultPreview';
import { isLocalPreview, raceApi } from './raceClient';

export const Splash = () => {
  const [data, setData] = useState<SplashResponse | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    let rollover: number | undefined;
    function load() {
      void raceApi.splash().then(
        (value) => {
          if (!active) return;
          setData(value);
          setUnavailable(false);
          rollover = window.setTimeout(
            load,
            86_400_000 - (value.serverNow % 86_400_000) + 250
          );
        },
        () => {
          if (active) setUnavailable(true);
        }
      );
    }
    load();
    return () => {
      active = false;
      window.clearTimeout(rollover);
    };
  }, []);
  return (
    <div className="blueprint-paper flex min-h-screen flex-col items-center justify-between gap-2 px-3 py-3 text-[#f5ebd6]">
      <div className="flex w-full max-w-md justify-between font-mono text-xs text-[#d4a843]">
        <span>DAILY VAULT RACE</span>
        <span>
          {data
            ? `CASE #${String(data.vault.caseNumber).padStart(3, '0')}`
            : '00:00 UTC'}
        </span>
      </div>
      <div className="flex w-full max-w-md flex-col items-center gap-2">
        <VaultScene layout={data?.vault.layout ?? null} />
        <div className="text-center">
          <h1 className="px-title text-3xl text-[#e6c46e]">VAULTLINE</h1>
          <p className="mt-2 text-base leading-tight">
            Crack today’s vault faster than anyone.
            <br />
            Then build one nobody else can crack.
          </p>
          {data && (
            <p className="mt-2 font-mono text-xs text-[#99f6e4]">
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
        {isLocalPreview ? (
          <a
            className="px-btn px-btn--gold flex min-h-[50px] w-full items-center justify-center text-sm"
            href="./game.html"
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
          {unavailable
            ? 'The live vault preview is unavailable.'
            : (data?.payoff ?? 'Loading today’s vault…')}
        </p>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
