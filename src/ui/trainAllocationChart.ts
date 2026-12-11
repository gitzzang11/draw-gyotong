/**
 * 편성 수 ↔ 첨두 혼잡도 곡선(SVG). 값은 게임 예상 계산에서 온 점을 그대로 잇는다.
 * 곡선 전체가 슬라이더다: 끌거나 방향키로 편성 수를 고른다.
 */
import { escapeHtml } from "./inspectorMarkup.ts";

export type CurvePoint = { sets: number; crowding: number | undefined };

export type CurveModel = {
  points: readonly CurvePoint[];
  /** x축 끝(편성 수) */
  axisMax: number;
  /** 고를 수 있는 최대 편성 수(기지 수용량) */
  pickMax: number;
  currentSets: number;
  targetSets: number;
  /** 이 편성 수를 넘는 구간은 자금이 모자라 못 산다(커리어). Infinity = 모두 가능 */
  affordableMax: number;
  recommended: number;
  valueText: string;
};

export const chartGeometry = { width: 356, height: 120, left: 30, right: 8, top: 10, bottom: 22 } as const;
const crowdingCeiling = 2;

export function chartX(sets: number, axisMax: number) {
  const { width, left, right } = chartGeometry;
  const span = Math.max(1, axisMax - 1);
  return left + (Math.max(1, sets) - 1) / span * (width - left - right);
}

function chartY(crowding: number) {
  const { height, top, bottom } = chartGeometry;
  return top + (1 - Math.min(Math.max(crowding, 0), crowdingCeiling) / crowdingCeiling) * (height - top - bottom);
}

/** 곡선 위 가로 위치(0~1 비율)를 편성 수로 바꾼다. 끌어서는 1편성 미만·기지 수용량 초과를 고르지 못한다. */
export function setsFromChartRatio(ratio: number, axisMax: number, pickMax: number) {
  const { width, left, right } = chartGeometry;
  const x = ratio * width;
  const sets = Math.round(1 + (x - left) / (width - left - right) * Math.max(1, axisMax - 1));
  return Math.max(Math.min(1, pickMax), Math.min(pickMax, sets));
}

export function renderCurveSvg(model: CurveModel) {
  const { width, height, left, right, top, bottom } = chartGeometry;
  const plotH = height - top - bottom;
  const x = (sets: number) => chartX(sets, model.axisMax);
  const finite = model.points.filter((point): point is { sets: number; crowding: number } => point.crowding !== undefined);
  const path = finite.map((point, index) => `${index === 0 ? "M" : "L"}${x(point.sets).toFixed(1)},${chartY(point.crowding).toFixed(1)}`).join("");
  const at = (sets: number) => finite.find((point) => point.sets === sets)?.crowding;
  const beyondDepot = model.pickMax < model.axisMax
    ? `<rect class="game-curve__dim" x="${x(model.pickMax) + 1}" y="${top}" width="${width - right - x(model.pickMax) - 1}" height="${plotH}"/><line class="game-curve__cap" x1="${x(model.pickMax)}" x2="${x(model.pickMax)}" y1="${top}" y2="${top + plotH}"/><text class="game-curve__cap-label" x="${x(model.pickMax) + 4}" y="${top + 12}">기지 ${model.pickMax}</text>`
    : "";
  const unaffordable = Number.isFinite(model.affordableMax) && model.affordableMax < model.pickMax
    ? `<rect class="game-curve__poor" x="${x(Math.max(1, model.affordableMax)) + 1}" y="${top}" width="${x(model.pickMax) - x(Math.max(1, model.affordableMax)) - 1}" height="${plotH}"/>`
    : "";
  const band = model.recommended >= 1 && model.recommended <= model.pickMax
    ? `<rect class="game-curve__band" x="${x(model.recommended) - 3}" y="${top}" width="6" height="${plotH}"/>`
    : "";
  const tickStep = Math.max(1, Math.ceil((model.axisMax - 1) / 4));
  const tickValues = [1];
  for (let tick = tickStep; tick < model.axisMax - tickStep / 2; tick += tickStep) if (tick > 1) tickValues.push(tick);
  tickValues.push(model.axisMax);
  const ticks = tickValues
    .map((tick) => `<text class="game-curve__tick" x="${x(tick)}" y="${height - 6}" text-anchor="middle">${tick}</text>`).join("");
  const nowCrowding = model.currentSets > 0 ? at(model.currentSets) : undefined;
  const now = nowCrowding !== undefined
    ? `<circle class="game-curve__now" cx="${x(model.currentSets)}" cy="${chartY(nowCrowding)}" r="5"/><text class="game-curve__now-label" x="${x(model.currentSets)}" y="${chartY(nowCrowding) - 9}" text-anchor="middle">지금</text>`
    : "";
  const pickCrowding = model.targetSets > 0 ? at(model.targetSets) : undefined;
  const pick = model.targetSets > 0
    ? `<line class="game-curve__pick-line" x1="${x(model.targetSets)}" x2="${x(model.targetSets)}" y1="${top}" y2="${top + plotH}"/>${pickCrowding !== undefined
      ? `<rect class="game-curve__pick" x="${x(model.targetSets) - 6}" y="${chartY(pickCrowding) - 6}" width="12" height="12" rx="2"/><text class="game-curve__pick-label" x="${Math.min(x(model.targetSets) + 9, width - 46)}" y="${chartY(pickCrowding) + 16}">${Math.round(pickCrowding * 100)}%</text>`
      : ""}`
    : "";
  return `<svg class="game-curve" data-train-curve data-axis-max="${model.axisMax}" data-pick-max="${model.pickMax}" viewBox="0 0 ${width} ${height}" role="slider" tabindex="0" aria-label="목표 편성 수 · 첨두 혼잡도 곡선" aria-valuemin="0" aria-valuemax="${model.pickMax}" aria-valuenow="${model.targetSets}" aria-valuetext="${escapeHtml(model.valueText)}">
    ${band}${unaffordable}${beyondDepot}
    <line class="game-curve__full" x1="${left}" x2="${width - right}" y1="${chartY(1)}" y2="${chartY(1)}"/>
    <text class="game-curve__axis game-curve__axis--full" x="${left - 4}" y="${chartY(1) + 4}" text-anchor="end">100</text>
    <text class="game-curve__axis" x="${left - 4}" y="${chartY(0.5) + 4}" text-anchor="end">50</text>
    <text class="game-curve__axis" x="${left - 4}" y="${chartY(2) + 8}" text-anchor="end">200</text>
    <path class="game-curve__path" d="${path}"/>
    ${ticks}${now}${pick}
  </svg>`;
}
