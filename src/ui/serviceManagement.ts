/**
 * 운행 계통 관리 화면의 순수 계산·마크업(DOM·게임 상태를 직접 읽지 않는다).
 * 정차 패턴 띠·세로 노선도·계통 목록 행·"지금 → 바꾼 뒤" 표를 만든다. 수치는 모두 호출하는 쪽이 게임 규칙으로 계산해 넘긴다.
 */
import { escapeHtml, safeColor } from "./inspectorMarkup.ts";

export type LineTab = "overview" | "services" | "settings";

/** 노선 패널을 열 때 보일 탭: 마지막으로 보던 노선이 같으면 그 탭, 다른 노선이면 개요 */
export function lineTabOnOpen(last: { tab: LineTab; routeId: string | null }, routeId: string): LineTab {
  return last.routeId === routeId ? last.tab : "overview";
}

export type ServiceKind = "local" | "express";

export const serviceKindLabel: Record<ServiceKind, string> = { local: "완행", express: "급행" };

/** 정차 패턴에서 정한다: 서지 않는 역이 하나라도 있으면 급행, 모든 역에 서면 완행. */
export function deriveServiceKind(stationIds: readonly string[], stopStationIds: readonly string[]): ServiceKind {
  const stops = new Set(stopStationIds);
  return stationIds.some((id) => !stops.has(id)) ? "express" : "local";
}

/** 새 계통의 자동 이름: 「행선지 + 종류」. */
export function autoServiceName(destinationName: string, kind: ServiceKind) {
  return `${destinationName}행 ${serviceKindLabel[kind]}`;
}

export function countStops(stationIds: readonly string[], stopStationIds: readonly string[]) {
  const stops = new Set(stopStationIds);
  const stopCount = stationIds.filter((id) => stops.has(id)).length;
  return { stops: stopCount, passes: stationIds.length - stopCount };
}

export interface StripStation {
  id: string;
  name: string;
  transfer: boolean;
}

function stateLabel(stop: boolean) {
  return stop ? "정차" : "통과";
}

/** 가로 정차 패턴 띠: 역마다 44px 이상 누르는 칸이 있고, 누르면 정차/통과가 바뀐다(기점·종점은 잠김). */
export function renderStopStrip(stations: readonly StripStation[], stopIds: ReadonlySet<string>, changedIds: ReadonlySet<string>, color: string) {
  const last = stations.length - 1;
  const cells = stations.map((station, index) => {
    const stop = stopIds.has(station.id);
    const end = index === 0 || index === last;
    const classes = ["game-stop-strip__st", stop ? "is-stop" : "is-pass"];
    if (end) classes.push("is-end");
    if (index === 0) classes.push("is-first");
    if (index === last) classes.push("is-last");
    if (station.transfer) classes.push("is-transfer");
    if (changedIds.has(station.id)) classes.push("is-changed");
    const label = `${station.name} ${stateLabel(stop)}${end ? " · 기점·종점 필수" : ""}`;
    return `<button type="button" class="${classes.join(" ")}" role="switch" aria-checked="${stop}" data-stop-station="${escapeHtml(station.id)}" aria-label="${escapeHtml(label)}"${end ? ` aria-disabled="true"` : ""}><i class="game-stop-strip__dot" aria-hidden="true"></i><span class="game-stop-strip__name" aria-hidden="true">${escapeHtml(station.name)}</span></button>`;
  }).join("");
  return `<div class="game-stop-strip" role="group" aria-label="정차 패턴" style="--service-color:${safeColor(color)}">${cells}</div>`;
}

/** 세로 정차 패턴: 역마다 한 줄(44px 이상)에 하루 승하차와 정차/통과 상태를 보인다. */
export function renderStopVerticalList(
  stations: readonly StripStation[],
  stopIds: ReadonlySet<string>,
  changedIds: ReadonlySet<string>,
  boardings: Readonly<Record<string, number>>,
  color: string,
) {
  const last = stations.length - 1;
  const rows = stations.map((station, index) => {
    const stop = stopIds.has(station.id);
    const end = index === 0 || index === last;
    const classes = ["game-vstop", stop ? "is-stop" : "is-pass"];
    if (index === 0) classes.push("is-first");
    if (index === last) classes.push("is-last");
    if (end) classes.push("is-end");
    if (changedIds.has(station.id)) classes.push("is-changed");
    const label = `${station.name} ${stateLabel(stop)}${end ? " · 기점·종점 필수" : ""}`;
    return `<button type="button" class="${classes.join(" ")}" role="switch" aria-checked="${stop}" data-stop-station="${escapeHtml(station.id)}" aria-label="${escapeHtml(label)}"${end ? ` aria-disabled="true"` : ""}><span class="game-vstop__line" aria-hidden="true"><i></i></span><span class="game-vstop__name">${escapeHtml(station.name)}${station.transfer ? `<em>환승</em>` : ""}</span><span class="game-vstop__ride">${(boardings[station.id] ?? 0).toLocaleString("ko-KR")}명</span><span class="game-vstop__state" aria-hidden="true">${stateLabel(stop)}</span></button>`;
  }).join("");
  return `<div class="game-stop-vlist" role="group" aria-label="정차 패턴" style="--service-color:${safeColor(color)}">${rows}</div>`;
}

/** 계통 목록 행에 쓰는 작은 정차 띠(누를 수 없다). */
export function renderCompactStrip(stopFlags: readonly boolean[], color: string) {
  const width = 610;
  const pad = 8;
  const count = stopFlags.length;
  const step = count > 1 ? (width - pad * 2) / (count - 1) : 0;
  const x = (index: number) => (pad + index * step).toFixed(1);
  const marks = stopFlags.map((stop, index) => stop
    ? `<circle class="game-svc__stop" cx="${x(index)}" cy="12" r="4.5"/>`
    : `<line class="game-svc__pass" x1="${x(index)}" x2="${x(index)}" y1="8" y2="16"/>`).join("");
  const stops = stopFlags.filter(Boolean).length;
  return `<svg class="game-svc__strip" viewBox="0 0 ${width} 24" role="img" aria-label="정차 ${stops}역 · 통과 ${count - stops}역" style="--service-color:${safeColor(color)}"><line class="game-svc__track" x1="${pad}" x2="${width - pad}" y1="12" y2="12"/>${marks}</svg>`;
}

export interface ServiceRowView {
  id: string;
  name: string;
  kind: ServiceKind;
  color: string;
  selected: boolean;
  sets: number;
  headwayMin: number;
  stopFlags: readonly boolean[];
  fromName: string;
  toName: string;
  roundTripMin: number;
}

export function renderServiceRow(row: ServiceRowView) {
  const stops = row.stopFlags.filter(Boolean).length;
  const passes = row.stopFlags.length - stops;
  const meta = row.sets > 0
    ? `<b>${row.sets}편성</b> · 배차 ${row.headwayMin.toFixed(1)}분`
    : `<b>0편성</b> · 열차 없음`;
  const roundTrip = row.roundTripMin > 0 ? `왕복 ${Math.round(row.roundTripMin)}분${row.sets > 0 ? "" : " (1편성 기준)"}` : "왕복 -";
  return `<button type="button" class="game-svc" data-operating-service-id="${escapeHtml(row.id)}" aria-pressed="${row.selected}">
    <span class="game-svc__name"><span class="game-svc__title">${escapeHtml(row.name)}</span><span class="game-svc__kind${row.kind === "express" ? " is-express" : ""}">${serviceKindLabel[row.kind]}</span></span>
    <span class="game-svc__meta">${meta}</span>
    <span class="game-svc__stripbox">${renderCompactStrip(row.stopFlags, row.color)}</span>
    <span class="game-svc__foot"><span>${escapeHtml(row.fromName)} → ${escapeHtml(row.toName)}</span><span>정차 ${stops} · 통과 ${passes}</span><span>${roundTrip}</span></span>
  </button>`;
}

export interface CompareRow {
  label: string;
  /** 새 계통에는 비교할 "지금"이 없다 */
  from?: string;
  to: string;
  tone: "" | "good" | "bad";
}

export function renderCompareTable(rows: readonly CompareRow[], caption: string) {
  if (rows.length === 0) return "";
  const comparing = rows.some((row) => row.from !== undefined);
  const head = comparing ? `<tr><th scope="col"><span class="dg-sr-only">항목</span></th><th scope="col">지금</th><th scope="col"><span class="dg-sr-only">에서</span></th><th scope="col">바꾼 뒤</th></tr>` : `<tr><th scope="col"><span class="dg-sr-only">항목</span></th><th scope="col">예상</th></tr>`;
  const body = rows.map((row) => comparing
    ? `<tr><th scope="row">${escapeHtml(row.label)}</th><td>${escapeHtml(row.from ?? "-")}</td><td class="game-svc-cmp__arrow" aria-hidden="true">→</td><td class="game-svc-cmp__to${row.tone ? ` is-${row.tone}` : ""}">${escapeHtml(row.to)}</td></tr>`
    : `<tr><th scope="row">${escapeHtml(row.label)}</th><td class="game-svc-cmp__to${row.tone ? ` is-${row.tone}` : ""}">${escapeHtml(row.to)}</td></tr>`).join("");
  return `<table class="game-svc-cmp" aria-label="${escapeHtml(caption)}"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

export interface DraftOperation {
  trainSets: number;
  /** 열차가 없을 때는 1편성 기준으로 낸 값 */
  roundTripMin: number;
  headwayMin: number;
}

export interface ServiceDraftInput {
  isNew: boolean;
  stationIds: readonly string[];
  stationNames: Readonly<Record<string, string>>;
  transferIds: ReadonlySet<string>;
  /** 저장된 정차역(새 계통이면 없음) */
  savedStopIds?: readonly string[];
  draftStopIds: readonly string[];
  savedOperation?: DraftOperation;
  draftOperation: DraftOperation;
  /** 역별 하루 승하차 */
  boardings: Readonly<Record<string, number>>;
  /** 이 계통을 뺀 다른 계통들의 정차역 */
  otherServiceStops: readonly (readonly string[])[];
}

export interface ServiceDraftSummary {
  kind: ServiceKind;
  stops: number;
  passes: number;
  changedIds: string[];
  timing: CompareRow[];
  reach: CompareRow[];
  hints: string[];
  roundTripLabel: string;
  /** 한 줄 요약(행동 막대용) */
  line: string;
}

function tone(from: number, to: number): CompareRow["tone"] {
  if (to > from) return "bad";
  if (to < from) return "good";
  return "";
}

const maxEffectStations = 2;

export function buildServiceDraftSummary(input: ServiceDraftInput): ServiceDraftSummary {
  const draft = new Set(input.draftStopIds);
  const saved = input.savedStopIds ? new Set(input.savedStopIds) : null;
  const { stops, passes } = countStops(input.stationIds, input.draftStopIds);
  const kind = deriveServiceKind(input.stationIds, input.draftStopIds);
  const name = (id: string) => input.stationNames[id] ?? id;
  const changedIds = saved ? input.stationIds.filter((id) => saved.has(id) !== draft.has(id)) : [];
  const sets = input.draftOperation.trainSets;
  const roundLabel = sets > 0 ? "왕복 시간" : "왕복 시간 (1편성 기준)";
  const roundTo = `${Math.round(input.draftOperation.roundTripMin)}분`;

  const timing: CompareRow[] = [];
  const base = input.savedOperation;
  if (base) {
    timing.push({ label: roundLabel, from: `${Math.round(base.roundTripMin)}분`, to: roundTo, tone: tone(Math.round(base.roundTripMin), Math.round(input.draftOperation.roundTripMin)) });
    if (sets > 0) {
      const from = Math.round(base.headwayMin * 10) / 10;
      const to = Math.round(input.draftOperation.headwayMin * 10) / 10;
      timing.push({ label: `같은 ${sets}편성의 배차`, from: `${from.toFixed(1)}분`, to: `${to.toFixed(1)}분`, tone: tone(from, to) });
    }
  } else {
    timing.push({ label: roundLabel, to: roundTo, tone: "" });
  }

  const passedBoardings = (stopSet: ReadonlySet<string>) => input.stationIds.filter((id) => !stopSet.has(id)).reduce((sum, id) => sum + (input.boardings[id] ?? 0), 0);
  const formatPeople = (value: number) => `${value.toLocaleString("ko-KR")}명`;
  const reach: CompareRow[] = [];
  const draftPassed = passedBoardings(draft);
  if (saved) {
    const from = passedBoardings(saved);
    reach.push({ label: "통과역 하루 승하차", from: formatPeople(from), to: formatPeople(draftPassed), tone: tone(from, draftPassed) });
  } else {
    reach.push({ label: "통과역 하루 승하차", to: formatPeople(draftPassed), tone: "" });
  }

  const servedBy = (stationId: string, own: boolean) => input.otherServiceStops.filter((list) => list.includes(stationId)).length + (own ? 1 : 0);
  const hints: string[] = [];
  if (saved) {
    for (const id of changedIds.slice(0, maxEffectStations)) {
      const from = servedBy(id, saved.has(id));
      const to = servedBy(id, draft.has(id));
      reach.push({
        label: `${name(id)} 정차 계통`,
        from: `${from}개`,
        to: to === 0 ? "없음" : `${to}개`,
        tone: to === 0 ? "bad" : from === 0 ? "good" : "",
      });
    }
    if (changedIds.length > maxEffectStations) {
      reach.push({ label: `그 밖에 바뀐 역`, from: "-", to: `${changedIds.length - maxEffectStations}역`, tone: "" });
    }
  }
  for (const id of input.stationIds) {
    if (draft.has(id)) continue;
    if (input.transferIds.has(id)) hints.push(`${name(id)}은(는) 환승역입니다. 이 계통으로는 갈아탈 수 없습니다.`);
    if (servedBy(id, false) === 0) hints.push(`${name(id)}에는 서는 계통이 없습니다.`);
  }

  const roundTripLabel = `${sets > 0 ? "왕복" : "왕복 약"} ${roundTo}`;
  const line = `${roundTripLabel} · 정차 ${stops} · 통과 ${passes}`;
  return { kind, stops, passes, changedIds, timing, reach, hints, roundTripLabel, line };
}
