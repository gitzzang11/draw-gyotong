import { PanelManager } from "./panelManager";
import { escapeHtml } from "./inspectorMarkup";

export interface TrainPanelFleet {
  id: string;
  label: string;
  cars: number;
  capacity: number;
  speedKmh: number;
  sets: number;
}

export type TrainPanelTone = "good" | "bad" | "";

export interface TrainPanelRow {
  key: string;
  label: string;
  from: string;
  to: string;
  /** 좋아지면 good, 나빠지면 bad(색만으로 구분하지 않도록 ▲▼ 표시도 붙는다) */
  tone: TrainPanelTone;
  arrow: "" | "▲" | "▼";
}

export interface TrainPanelPreset {
  id: "min" | "rec" | "roomy";
  label: string;
  sets: number;
  note: string;
  selected: boolean;
}

export interface TrainPanelView {
  entityId: string;
  serviceName: string;
  color: string;
  selectedTrain?: string;
  operating: boolean;
  /** 지금 배치된 편성 수 */
  totalSets: number;
  headway: string;
  hourlyCapacity: number;
  stopCount: number;
  depotCapacity: number;
  fleets: TrainPanelFleet[];
  /** 노선 차종 (노선을 만들 때 정해져 바꿀 수 없다) */
  trainTypeLabel: string;
  trainTypeSummary: string;
  carOptions: number[];
  /** 새 편성의 차량 수 */
  cars: number;
  /** 고른 목표 */
  targetSets: number;
  targetHeadway: string;
  pickMax: number;
  /** ＋가 막혀 있을 때 그 이유 */
  stepUpBlockedReason?: string;
  curveHtml: string;
  presets: TrainPanelPreset[];
  rows: TrainPanelRow[];
  /** 기지 수용 막대: 목표 편성 수(기지 수용량으로 자른다) */
  depotUsed: number;
  hint?: string;
  canReviewDepot: boolean;
  primary: { label: string; cost: string; disabled: boolean };
  reason?: string;
  canReset: boolean;
}

export interface TrainPanelHandlers {
  onClick: (event: Event) => void;
  onPointerDown: (event: Event) => void;
  onPointerMove: (event: Event) => void;
  onPointerEnd: (event: Event) => void;
  onKeyDown: (event: Event) => void;
}

export class TrainPanel {
  readonly kind = "train";
  constructor(private readonly manager: PanelManager, private readonly content: HTMLElement) {}

  render(entityId: string, html: string, handlers: TrainPanelHandlers) {
    this.manager.render(this.kind, entityId, html);
    this.manager.bind(this.kind, "actions", this.content, "click", handlers.onClick);
    this.manager.bind(this.kind, "pointerdown", this.content, "pointerdown", handlers.onPointerDown);
    this.manager.bind(this.kind, "pointermove", this.content, "pointermove", handlers.onPointerMove);
    this.manager.bind(this.kind, "pointerup", this.content, "pointerup", handlers.onPointerEnd);
    this.manager.bind(this.kind, "pointercancel", this.content, "pointercancel", handlers.onPointerEnd);
    this.manager.bind(this.kind, "keydown", this.content, "keydown", handlers.onKeyDown);
  }

  renderView(view: TrainPanelView, handlers: TrainPanelHandlers) {
    const diff = view.targetSets - view.totalSets;
    const fleets = view.fleets.length === 0
      ? `<p class="game-inspector__note">배치된 열차가 없습니다.</p>`
      : `<ul class="game-train__fleets" aria-label="배치된 편성">${view.fleets.map((fleet) => `<li><strong>${escapeHtml(fleet.label)} ${fleet.cars}량</strong> × ${fleet.sets}편성<small>편성당 ${fleet.capacity.toLocaleString("ko-KR")}명 · ${fleet.speedKmh}km/h</small></li>`).join("")}</ul>`;
    const rows = view.rows.map((row) => `<tr data-train-row="${row.key}"><th scope="row">${escapeHtml(row.label)}</th><td>${escapeHtml(row.from)}</td><td class="game-train__arrow" aria-hidden="true">→</td><td class="game-train__to${row.tone ? ` game-train__to--${row.tone}` : ""}">${row.arrow ? `<span aria-hidden="true">${row.arrow} </span>` : ""}${escapeHtml(row.to)}</td></tr>`).join("");
    const depotPct = view.depotCapacity > 0 ? Math.min(100, view.depotUsed / view.depotCapacity * 100) : 0;
    this.render(view.entityId, `
      <div class="dg-panel__body game-train__body">
        <div class="game-train__head">
          <span class="game-color-swatch" style="--selected-route-color:${escapeHtml(view.color)}" aria-hidden="true"></span>
          <div class="game-train__title"><strong class="dg-text-sign">${escapeHtml(view.serviceName)}</strong><small>${escapeHtml(view.trainTypeLabel)} · ${view.stopCount}개 정차 · 시간당 ${view.hourlyCapacity.toLocaleString("ko-KR")}명</small></div>
          <span class="game-train__state${view.operating ? " game-train__state--ok" : ""}">${view.operating ? "● 운행 중" : "‖ 열차 없음"}</span>
        </div>
        ${view.selectedTrain ? `<p class="game-inspector__note game-train__selected">선택한 열차 · ${escapeHtml(view.selectedTrain)}</p>` : ""}
        <div class="game-train__cols">
          <div class="game-train__col">
            <div class="game-train__pick">
              <button class="dg-btn dg-btn--quiet game-train__step" type="button" data-train-step="-1" aria-label="1편성 줄이기" ${view.targetSets <= 0 ? "disabled" : ""}>−</button>
              <div class="game-train__count"><small>지금 ${view.totalSets}편성 · 배차 ${escapeHtml(view.headway)}</small><strong>${view.targetSets}편성<small>배차 ${escapeHtml(view.targetHeadway)}</small></strong></div>
              <button class="dg-btn dg-btn--quiet game-train__step" type="button" data-train-step="1" aria-label="${escapeHtml(view.stepUpBlockedReason ? `1편성 늘리기 불가 · ${view.stepUpBlockedReason}` : "1편성 늘리기")}" ${view.targetSets >= view.pickMax ? `disabled title="${escapeHtml(view.stepUpBlockedReason ?? "")}"` : ""}>＋</button>
            </div>
            <div class="dg-seg game-train__presets" role="radiogroup" aria-label="목표 편성 수">
              ${view.presets.map((preset) => `<button class="dg-seg__item" type="button" role="radio" aria-checked="${preset.selected}" data-train-preset="${preset.id}" ${preset.sets <= 0 ? "disabled" : ""}><b>${escapeHtml(preset.label)} ${preset.sets}</b><span>${escapeHtml(preset.note)}</span></button>`).join("")}
            </div>
            <div class="game-train__chart"><h3 class="dg-panel__section-label">첨두 혼잡도 · 편성 수에 따라</h3>${view.curveHtml}</div>
          </div>
          <div class="game-train__col">
            ${view.hint ? `<p class="game-train__hint"><span class="game-train__hint-mark" aria-hidden="true">△</span><span>${escapeHtml(view.hint)}</span></p>` : ""}
            <table class="dg-table game-train__table" aria-label="지금과 바꾼 뒤 비교" aria-live="polite">
              <thead><tr><th scope="col"><span class="dg-sr-only">지표</span></th><th scope="col">지금</th><th scope="col"></th><th scope="col">바꾼 뒤</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
            <div class="game-train__cars"><span id="trainCarsLabel">새 편성 량 수</span>
              <div class="dg-seg game-train__carseg" role="radiogroup" aria-labelledby="trainCarsLabel">${view.carOptions.map((cars) => `<button class="dg-seg__item" type="button" role="radio" aria-checked="${cars === view.cars}" data-train-cars="${cars}" aria-label="${cars}량">${cars}</button>`).join("")}</div>
            </div>
            <div class="game-train__depot"><span>기지</span><span class="game-train__bar" role="img" aria-label="기지 ${Math.min(view.depotUsed, view.depotCapacity)} / ${view.depotCapacity}편성"><b style="width:${depotPct}%"></b></span><span>${Math.min(view.depotUsed, view.depotCapacity)} / ${view.depotCapacity}편성</span></div>
            ${fleets}
            <p class="game-train__type-note">${escapeHtml(view.trainTypeSummary)}</p>
          </div>
        </div>
      </div>
      <div class="dg-panel__actions game-train__actions">
        ${view.reason ? `<p class="game-train__reason" role="status">${escapeHtml(view.reason)}</p>` : ""}
        <div class="game-train__buttons">
          ${view.canReviewDepot ? `<button class="dg-btn dg-btn--secondary" type="button" data-train-action="depot">기지 확장 검토</button>` : ""}
          <button class="dg-btn dg-btn--secondary" type="button" data-train-action="reset" ${view.canReset ? "" : "disabled"}>지금대로</button>
          <button id="trainCommitButton" class="dg-btn dg-btn--primary game-train__commit" type="button" data-train-action="commit" data-train-delta="${diff}" ${view.primary.disabled ? "disabled" : ""}><span>${escapeHtml(view.primary.label)}</span>${view.primary.cost ? `<span class="dg-btn__cost">${escapeHtml(view.primary.cost)}</span>` : ""}</button>
        </div>
      </div>`, handlers);
  }

  close() { this.manager.close(this.kind); }
}
