import { useEffect, useState } from 'react';
import { asFloor, type PublicVault } from '../../shared/community';
import { createInitialPlayState, stepFloor } from '../../shared/engine';
import { VaultBoard } from './VaultBoard';

export const VaultReveal = ({ vault }: { vault: PublicVault }) => {
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [compare, setCompare] = useState(false);
  const actions = vault.reveal?.actions ?? [];
  const floor = {
    ...asFloor(vault.layout, vault.title),
    houseGhost: vault.reveal?.route ?? [],
  };
  let state = createInitialPlayState(floor);
  for (const action of actions.slice(0, step))
    state = stepFloor(floor, state, action).nextState;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(
      () => setStep((value) => (value >= actions.length ? value : value + 1)),
      400
    );
    return () => window.clearInterval(timer);
  }, [running, actions.length]);
  const done = step >= actions.length;
  if (!vault.reveal) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="px-label text-[9px] text-[#67e8f9]">
            Creator solution revealed
          </p>
          <p className="text-sm">
            {step}/{actions.length} moves ·{' '}
            {state.hasLoot ? 'Diamond secured' : 'Heading for the diamond'}
          </p>
        </div>
        <button
          type="button"
          className="px-btn min-h-[40px] px-3 text-[9px]"
          onClick={() => {
            if (done) setStep(0);
            setRunning(!running || done);
          }}
        >
          {running && !done ? 'Pause' : done ? 'Replay' : 'Play route'}
        </button>
      </div>
      <VaultBoard
        floor={floor}
        playerPos={state.pos}
        playerRoute={compare ? vault.attempt?.state.route : state.route}
        turn={state.turn}
        hasLoot={state.hasLoot}
        hasBonus={state.hasBonus}
        status={state.status}
        showGhost={true}
        interactive={false}
        onCellTap={() => {}}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="range"
          min="0"
          max={actions.length}
          value={step}
          aria-label="Creator solution move"
          onChange={(event) => {
            setStep(Number(event.target.value));
            setRunning(false);
          }}
          className="min-w-0 flex-1"
        />
        Move {step}
      </label>
      {vault.attempt && (
        <button
          type="button"
          onClick={() => setCompare((value) => !value)}
          className="px-btn min-h-[40px] text-[9px]"
        >
          {compare ? 'Hide my route' : 'Compare my route'} · dashed gold =
          creator
        </button>
      )}
    </section>
  );
};
