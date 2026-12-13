export interface BoundsBox {
  getSouth(): number;
  getWest(): number;
  getNorth(): number;
  getEast(): number;
}

export interface MaxBoundsMap<B extends BoundsBox> {
  options: { maxBounds?: unknown };
  setMaxBounds(bounds: B): unknown;
}

function sameBox(left: BoundsBox, right: BoundsBox) {
  return left.getSouth() === right.getSouth() && left.getWest() === right.getWest()
    && left.getNorth() === right.getNorth() && left.getEast() === right.getEast();
}

function isBoundsBox(value: unknown): value is BoundsBox {
  return typeof value === "object" && value !== null && typeof (value as BoundsBox).getSouth === "function";
}

/**
 * 화면(px)에 범위 전체가 들어가는 가장 큰 정수 줌. `spanPx`는 줌 `atZoom`에서 범위가 차지하는 px 크기다(웹 메르카토르는 줌 1마다 2배).
 * Leaflet getBoundsZoom은 결과를 지도의 현재 최소 줌 아래로 내리지 않으므로, 최소 줌을 넓힐 때는 이것을 쓴다.
 */
export function fitZoomForSpan(viewPx: { x: number; y: number }, spanPx: { x: number; y: number }, atZoom: number): number {
  const scale = Math.min(viewPx.x / spanPx.x, viewPx.y / spanPx.y);
  return Math.floor(Math.round((atZoom + Math.log2(scale)) * 100) / 100);
}

/**
 * 이동 범위가 바뀌었을 때만 넣는다. Leaflet은 범위를 넣을 때마다 지도를 범위 안으로 끌어오며 진행 중인 이동을 멈추고 moveend를 내는데,
 * 지역 경계를 다시 그릴 때마다 같은 범위를 다시 넣으면 moveend → 경계 다시 그리기 → 범위 설정이 프레임 없이 끝없이 돈다.
 */
export function setMaxBoundsIfChanged<B extends BoundsBox>(map: MaxBoundsMap<B>, bounds: B): boolean {
  const current = map.options.maxBounds;
  if (isBoundsBox(current) && sameBox(current, bounds)) return false;
  map.setMaxBounds(bounds);
  return true;
}
