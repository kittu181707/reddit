import { vaultDifficultyStars, type Difficulty } from '../../shared/race';

export function DifficultyStars({ difficulty }: { difficulty: Difficulty }) {
  const stars = vaultDifficultyStars(difficulty);
  return (
    <span
      className="inline-flex shrink-0 whitespace-nowrap text-sm text-[#e6c46e]"
      role="img"
      aria-label={`Difficulty: ${stars} out of 5 stars`}
    >
      <span aria-hidden="true">{'★'.repeat(stars)}</span>
      <span aria-hidden="true" className="text-[#a8b8cc]">
        {'☆'.repeat(5 - stars)}
      </span>
    </span>
  );
}
