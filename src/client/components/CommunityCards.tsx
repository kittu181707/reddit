import type { PublicVault, VaultLayout } from '../../shared/community';
import { getGuardFrame } from '../../shared/engine';

export const VaultThumbnail = ({ layout }: { layout: VaultLayout }) => (
  <svg
    viewBox="0 0 80 80"
    className="block w-full bg-[#07101c]"
    shapeRendering="crispEdges"
    aria-label="8 by 8 vault layout preview"
    role="img"
  >
    {Array.from({ length: 64 }, (_, i) => (
      <rect
        key={i}
        x={(i % 8) * 10 + 1}
        y={Math.floor(i / 8) * 10 + 1}
        width="8"
        height="8"
        fill="#23334a"
      />
    ))}
    {layout.walls.map((p) => (
      <rect
        key={`${p.x},${p.y}`}
        x={p.x * 10}
        y={p.y * 10}
        width="10"
        height="10"
        fill="#677b92"
      />
    ))}
    {layout.vents.flatMap((v, i) =>
      [v.a, v.b].map((p, j) => (
        <rect
          key={`${i}-${j}`}
          x={p.x * 10 + 2}
          y={p.y * 10 + 2}
          width="6"
          height="6"
          fill="none"
          stroke="#2dd4bf"
        />
      ))
    )}
    {layout.lasers.map((l) => (
      <rect
        key={`${l.x},${l.y}`}
        x={l.x * 10 + 1}
        y={l.y * 10 + 4}
        width="8"
        height="2"
        fill="#fb7185"
      />
    ))}
    {layout.guards.map((g) => {
      const p = getGuardFrame(g, 0);
      return (
        <rect
          key={g.id}
          x={p.x * 10 + 2}
          y={p.y * 10 + 2}
          width="6"
          height="6"
          fill="#608fd2"
        />
      );
    })}
    <rect
      x={layout.start.x * 10 + 2}
      y={layout.start.y * 10 + 2}
      width="6"
      height="6"
      fill="#fbbf24"
    />
    <path
      d={`M${layout.loot.x * 10 + 5},${layout.loot.y * 10 + 1} l4,4 -4,4 -4,-4Z`}
      fill="#67e8f9"
    />
    <rect
      x={layout.exit.x * 10 + 1}
      y={layout.exit.y * 10 + 1}
      width="8"
      height="8"
      fill="none"
      stroke="#86efac"
      strokeWidth="2"
    />
  </svg>
);

export const VaultCard = ({
  vault,
  onOpen,
}: {
  vault: PublicVault;
  onOpen: (vault: PublicVault) => void;
}) => (
  <article className="vault-feed-row">
    <button
      type="button"
      className="vault-thumbnail"
      onClick={() => onOpen(vault)}
      aria-label={`Open ${vault.title}`}
    >
      <VaultThumbnail layout={vault.layout} />
    </button>
    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[17px] leading-tight text-[#f5ebd6]">
            {vault.title}
          </h3>
          <p className="text-[12px] text-[#c0ccdc]">
            u/{vault.creator.username}
            {vault.isOwn ? ' · yours' : ''}
          </p>
        </div>
        <span className="font-mono text-[8px] text-[#d4a843]">
          {vault.competitionId.slice(5)}
        </span>
      </div>
      <p className="mt-2 text-[12px] text-[#9cacc1]">
        {vault.stats.challengers} challengers · {vault.stats.escaped} escaped ·{' '}
        {vault.stats.failed} failed
      </p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[11px] text-[#88a899]">
          {vault.stats.escapePct !== null
            ? `${vault.stats.escapePct}% escaped`
            : 'Escape rate after 5 finished runs'}
        </span>
        <button
          type="button"
          onClick={() => onOpen(vault)}
          className="px-btn px-btn--gold min-h-[38px] px-3 text-[9px]"
        >
          {vault.status !== 'published'
            ? 'Reveal'
            : vault.isOwn
              ? 'Inspect'
              : vault.attempt?.status === 'in_progress'
                ? 'Resume'
                : vault.attempt
                  ? vault.attempt.status === 'escaped'
                    ? 'Escaped ✓'
                    : 'Result'
                  : 'Challenge'}
        </button>
      </div>
    </div>
  </article>
);
