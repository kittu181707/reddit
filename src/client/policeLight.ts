import { DIR_DELTA } from '../shared/engine';
import type { Direction } from '../shared/types';

const TORCH_ANGLE: Readonly<Record<Direction, number>> = {
  N: 0,
  E: 90,
  S: 180,
  W: 270,
};

// Both the held torch and its floor beam use this lens position, including
// when the cop mirrors to face left. The sprite stays upright like the art.
export function getPoliceTorchPose(
  cx: number,
  cy: number,
  facing: Direction,
  px: number
) {
  const scale = px / 2;
  const x = cx + (facing === 'W' ? -6 : 6) * px;
  const y = cy + 6 * px;
  const d = DIR_DELTA[facing];
  return {
    x,
    y,
    scale,
    angle: TORCH_ANGLE[facing],
    lensX: x + d.x * 14 * scale,
    lensY: y + d.y * 14 * scale,
  };
}
