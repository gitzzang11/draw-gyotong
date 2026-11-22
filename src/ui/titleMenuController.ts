/**
 * 시작 화면(타이틀)의 이어하기·새 게임 안내판·불러오기 목록·세이브 편집기.
 *
 * 슬롯 목록의 표시 문구와 마크업, 안내판 열고 닫기, 슬롯 불러오기/삭제 요청, 세이브 편집기 입력만 소유한다.
 * 실제 게임 시작·불러오기·저장소 접근은 주입받은 콜백이 맡는다(이 모듈은 게임 런타임 상태를 모른다).
 */
import { bindBackdropDismiss } from "./backdropDismiss.ts";
import { escapeHtml } from "./inspectorMarkup.ts";
import { formatDate, formatPlayTime, formatSignedCost } from "./displayFormatters.ts";
import { saveEditedSlot as persistEditedSlot, type SaveSlotEditorInput } from "./saveSlotEditorController.ts";

export type TitleMenuMode = "sandbox" | "career";
export type TitleMenuDifficulty = "easy" | "normal" | "hard";
export type TitleMenuSaveEditorInput = SaveSlotEditorInput<TitleMenuMode, TitleMenuDifficulty>;

export type TitleMenuSlot = {
  slotId: string;
  slotName: string;
  mode: string;
  difficulty: string;
  cityId: string;
  cash: number;
  updatedAt: number;
  playTimeSeconds: number;
  bankrupt: boolean;
  routeCount: number;
  stationCount: number;
};

export type TitleMenuMeta = {
  slotId: string;
  slotName: string;
  mode: string;
  difficulty: string;
  cityId: string;
  networkTitle?: string;
};

export type TitleMenuCity = {
  name: string;
  description: string;
  demandMultiplier: number;
  constructionMultiplier: number;
};

export const EMPTY_SLOT_LIST_HTML = `<p class="game-news__empty"><strong>저장된 세이브가 없습니다</strong><span class="game-inspector__note">메뉴의 새 게임으로 시작하세요.</span></p>`;
export const EMPTY_CONTINUE_META = "저장된 세이브 없음";

/** 가장 최근에 저장한 슬롯. 이어하기가 연다. 같은 시각이면 목록에서 앞선 슬롯을 쓴다. */
export function selectLatestSlot<T extends { updatedAt: number }>(slots: readonly T[]): T | null {
  let latest: T | null = null;
  for (const slot of slots) {
    if (!latest || slot.updatedAt > latest.updatedAt) latest = slot;
  }
  return latest;
}

export function formatContinueSlotMeta(slot: TitleMenuSlot | null): string {
  return slot ? `${slot.slotName} · ${formatDate(slot.updatedAt)}` : EMPTY_CONTINUE_META;
}

export function formatSlotCount(count: number): string {
  return count > 0 ? `세이브 ${count}개` : "";
}

export function formatSlotMode(mode: string): string {
  return mode === "sandbox" ? "샌드박스" : "커리어";
}

export type TitleSlotView = {
  slotId: string;
  slotName: string;
  cashText: string;
  cityLabel: string;
  modeLabel: string;
  difficultyLabel: string;
  bankrupt: boolean;
  detailText: string;
  editLabel: string;
  deleteLabel: string;
};

/** 슬롯 한 줄이 보여 줄 값. 목록 순서·화면 문구는 이 값에서만 나온다. */
export function buildSlotView(
  slot: TitleMenuSlot,
  cities: Record<string, { name: string }>,
  difficultyLabels: Record<string, { label: string }>,
): TitleSlotView {
  return {
    slotId: slot.slotId,
    slotName: slot.slotName,
    cashText: formatSignedCost(slot.cash),
    cityLabel: cities[slot.cityId]?.name ?? "도시",
    modeLabel: formatSlotMode(slot.mode),
    difficultyLabel: difficultyLabels[slot.difficulty]?.label || "보통",
    bankrupt: slot.bankrupt,
    detailText: `노선 ${slot.routeCount}개 · 역 ${slot.stationCount}개 · 플레이 ${formatPlayTime(slot.playTimeSeconds)} · ${formatDate(slot.updatedAt)} 저장`,
    editLabel: `${slot.slotName} 세이브 수정`,
    deleteLabel: `${slot.slotName} 세이브 삭제`,
  };
}

export function renderSlotListHtml(
  slots: readonly TitleMenuSlot[],
  cities: Record<string, { name: string }>,
  difficultyLabels: Record<string, { label: string }>,
): string {
  return slots.map((slot) => {
    const view = buildSlotView(slot, cities, difficultyLabels);
    return `
        <article class="game-slot">
          <button class="game-slot__main" data-slot-id="${view.slotId}" type="button">
            <span class="game-slot__head"><strong>${escapeHtml(view.slotName)}</strong><span class="game-slot__cash">${view.cashText}</span></span>
            <span class="game-slot__tags"><span class="dg-tag">${view.cityLabel}</span><span class="dg-tag">${view.modeLabel}</span><span class="dg-tag">${view.difficultyLabel}</span>${view.bankrupt ? `<span class="dg-tag dg-tag--error"><i class="dg-tag__icon" aria-hidden="true">✕</i>파산</span>` : ""}</span>
            <small>${view.detailText}</small>
          </button>
          <button class="dg-icon-btn" data-edit-slot-id="${view.slotId}" type="button" aria-label="${escapeHtml(view.editLabel)}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M4 16 L4.5 12.5 L13 4 L16 7 L7.5 15.5 Z M11 6 L14 9"/></svg>
          </button>
          <button class="dg-icon-btn game-slot__delete" data-delete-slot-id="${view.slotId}" data-slot-name="${escapeHtml(view.slotName)}" type="button" aria-label="${escapeHtml(view.deleteLabel)}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M4 6 H16 M8 6 V4 H12 V6 M6 6 L7 17 H13 L14 6"/></svg>
          </button>
        </article>
      `;
  }).join("");
}

export type DeleteSlotFlowDeps = {
  /** 삭제를 시작할 때 이 슬롯이 활성 세이브였는지(자동 저장 중지 판단). */
  wasActiveSlot: boolean;
  /** 지금 세션이 가리키는 슬롯. 취소는 세션 플래그만 지우므로 삭제 뒤에는 슬롯 ID로 판단한다. */
  getActiveSlotId: () => string | undefined;
  /** 삭제 전: 진행 중 세션이면 자동 저장을 멈추고 대기 중인 쓰기를 취소한다. */
  cancelActiveSession: () => void;
  removeSlot: (slotId: string) => Promise<void>;
  /** 활성 슬롯을 지운 뒤: 월드와 메타를 초기화한다(저장된 세계·진행 기록 정리). */
  discardActiveSession: () => void;
  showStartScreen: () => void;
  refreshSlots: () => Promise<void>;
  refreshViews: () => void;
  notifyDeleted: () => void;
  /** 삭제가 실패하면 활성 세션 표시와 자동 저장을 되돌린다. */
  restoreActiveSession: () => void;
  reportError: (error: unknown) => void;
};

/**
 * 슬롯 하나를 지우는 순서: (활성 슬롯이면) 자동 저장 중지·쓰기 취소 → 저장소에서 삭제 →
 * 활성 슬롯이면 월드 초기화와 시작 화면 표시 → 목록 새로 고침 → 화면 갱신 → 알림.
 * 실패하면 활성 세션 표시를 되돌리고 오류를 알린다.
 */
export async function deleteSaveSlotFlow(slotId: string, deps: DeleteSlotFlowDeps): Promise<boolean> {
  if (!slotId) return false;
  if (deps.wasActiveSlot) deps.cancelActiveSession();
  try {
    await deps.removeSlot(slotId);
    // 기다리는 사이 다른 세이브를 불러왔을 수 있다: 그때는 지금 플레이 중인 세이브를 초기화하지 않는다.
    if (deps.wasActiveSlot && deps.getActiveSlotId() === slotId) {
      deps.discardActiveSession();
      deps.showStartScreen();
    }
    await deps.refreshSlots();
    deps.refreshViews();
    deps.notifyDeleted();
    return true;
  } catch (error) {
    if (deps.wasActiveSlot && deps.getActiveSlotId() === slotId) deps.restoreActiveSession();
    deps.reportError(error);
    return false;
  }
}

export type TitleMenuElements = {
  startScreen: HTMLElement | null;
  slotList: HTMLElement | null;
  continueButton: HTMLButtonElement | null;
  continueSlotMeta: HTMLElement | null;
  loadSlotCount: HTMLElement | null;
  modeSelect: HTMLSelectElement | null;
  difficultySelect: HTMLSelectElement | null;
  citySelect: HTMLSelectElement | null;
  cityPicker: HTMLElement | null;
  cityNote: HTMLElement | null;
  slotNameInput: HTMLInputElement | null;
  newGameButton: HTMLButtonElement | null;
  saveEditorDialog: HTMLElement | null;
  saveEditorForm: HTMLFormElement | null;
  closeSaveEditorButton: HTMLButtonElement | null;
  cancelSaveEditorButton: HTMLButtonElement | null;
  submitSaveEditorButton: HTMLButtonElement | null;
  saveEditorNameInput: HTMLInputElement | null;
  saveEditorModeSelect: HTMLSelectElement | null;
  saveEditorDifficultySelect: HTMLSelectElement | null;
  saveEditorNetworkTitleInput: HTMLInputElement | null;
  saveEditorCityReadout: HTMLElement | null;
  saveEditorError: HTMLElement | null;
};

/** 제목 안내판 뒤로가기에 쓰는 브라우저 기록. 테스트에서는 가짜를 넣는다. */
export type TitleMenuHistory = {
  pushState(state: unknown, unused: string): void;
  back(): void;
  readonly state: unknown;
};

export type TitleMenuEventTarget = {
  addEventListener(type: string, listener: (event: any) => void): void;
};

export type TitleMenuDependencies<TState, TMeta extends TitleMenuMeta> = {
  getSlots: () => readonly TitleMenuSlot[];
  cities: Record<string, TitleMenuCity>;
  difficulties: Record<string, { label: string }>;
  getUnlockedCityIds: () => readonly string[];
  createNewGame: (setup: { mode: TitleMenuMode; difficulty: string; cityId: string; slotName: string }) => void;
  loadSlot: (slotId: string) => void;
  openSettings: () => void;
  isActiveSlot: (slotId: string) => boolean;
  getActiveSlotId: () => string | undefined;
  flushActiveSlot: () => Promise<void>;
  readSlot: (slotId: string) => Promise<{ state: TState; meta: TMeta } | null>;
  buildMeta: (meta: TMeta, input: TitleMenuSaveEditorInput, updatedAt: number) => TMeta;
  updateSlot: (state: TState, meta: TMeta) => Promise<void>;
  applyActiveMeta: (meta: TMeta) => void;
  refreshSlots: () => Promise<void>;
  refreshViews: () => void;
  setStatus: (status: string) => void;
  notifySaveEdited: () => void;
  removeSlot: (slotId: string) => Promise<void>;
  cancelActiveSession: () => void;
  discardActiveSession: () => void;
  restoreActiveSession: () => void;
  openDeleteConfirm: (title: string, detail: string, confirmLabel: string, action: () => void) => void;
  showToast: (message: string) => void;
  playFeedback: (kind: "confirm") => void;
  showError: (message: string) => void;
  reportError: (error: unknown) => void;
  history: TitleMenuHistory;
  windowTarget: TitleMenuEventTarget;
  documentTarget: TitleMenuEventTarget;
};

const cityPresentation: Record<string, { code: string; landmark: string }> = {
  seoul: { code: "SEO", landmark: "수도권" },
  busan: { code: "BSN", landmark: "해안 도시" },
  daejeon: { code: "DJN", landmark: "중부 거점" },
  gwangju: { code: "GWJ", landmark: "남부 도시" },
};

export class TitleMenuController<TState, TMeta extends TitleMenuMeta> {
  private editingSaveSlotId: string | null = null;

  constructor(
    private readonly elements: TitleMenuElements,
    private readonly deps: TitleMenuDependencies<TState, TMeta>,
  ) {
    this.bind();
  }

  /** 도시 목록과 슬롯 목록, 이어하기 문구를 지금 상태로 다시 그린다. */
  render() {
    this.renderCityOptions();
    const { slotList, continueButton, continueSlotMeta, loadSlotCount } = this.elements;
    if (!slotList) return;
    const slots = this.deps.getSlots();
    if (slots.length === 0) {
      slotList.innerHTML = EMPTY_SLOT_LIST_HTML;
      if (continueButton) continueButton.disabled = true;
      setText(continueSlotMeta, EMPTY_CONTINUE_META);
      setText(loadSlotCount, "");
      return;
    }
    if (continueButton) continueButton.disabled = false;
    setText(continueSlotMeta, formatContinueSlotMeta(selectLatestSlot(slots)));
    setText(loadSlotCount, formatSlotCount(slots.length));
    slotList.innerHTML = renderSlotListHtml(slots, this.deps.cities, this.deps.difficulties);
    slotList.querySelectorAll<HTMLButtonElement>("[data-slot-id]").forEach((button) => {
      button.addEventListener("click", () => this.deps.loadSlot(button.dataset.slotId || ""));
    });
    slotList.querySelectorAll<HTMLButtonElement>("[data-edit-slot-id]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        void this.openSaveEditor(button.dataset.editSlotId || "");
      });
    });
    slotList.querySelectorAll<HTMLButtonElement>("[data-delete-slot-id]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.requestSlotDeletion(button.dataset.deleteSlotId || "", button.dataset.slotName || "이 세이브");
      });
    });
  }

  /** 도시 잠금·선택 상태와 도시 카드, 설명을 새 게임 안내판에 맞춘다. */
  renderCityOptions() {
    const { citySelect, cityPicker } = this.elements;
    if (!citySelect) return;
    const selectedMode = (this.elements.modeSelect?.value as TitleMenuMode) || "sandbox";
    const unlocked = selectedMode === "sandbox" ? Object.keys(this.deps.cities) : this.deps.getUnlockedCityIds();
    const current = citySelect.value || "seoul";
    const cityIds = Object.keys(this.deps.cities);
    citySelect.innerHTML = cityIds
      .map((cityId) => {
        const locked = !unlocked.includes(cityId);
        return `<option value="${cityId}" ${locked ? "disabled" : ""}>${this.deps.cities[cityId].name}${locked ? " 잠김" : ""}</option>`;
      })
      .join("");
    citySelect.value = unlocked.includes(current) ? current : "seoul";
    if (cityPicker) {
      cityPicker.innerHTML = cityIds.map((cityId) => {
        const city = this.deps.cities[cityId];
        const presentation = cityPresentation[cityId] ?? { code: cityId.slice(0, 3).toUpperCase(), landmark: "지역" };
        const locked = !unlocked.includes(cityId);
        const selected = cityId === citySelect.value;
        const demand = city.demandMultiplier >= 1.2 ? "수요 높음" : city.demandMultiplier <= 0.85 ? "수요 낮음" : "수요 보통";
        const cost = city.constructionMultiplier > 1 ? "공사비 높음" : city.constructionMultiplier < 1 ? "공사비 절감" : "공사비 보통";
        return `<button type="button" class="game-city" data-city-id="${cityId}" role="radio" aria-checked="${selected}" ${locked ? "disabled" : ""}>
        <span class="game-city__code" aria-hidden="true">${presentation.code}</span>
        <span class="game-route-item__text"><strong>${city.name}${locked ? " · 잠김" : ""}</strong><small>${presentation.landmark} · ${demand} · ${cost}</small></span>
      </button>`;
      }).join("");
    }
    this.updateCityNote();
  }

  updateCityNote() {
    const { citySelect, cityPicker } = this.elements;
    const cityId = citySelect?.value || "seoul";
    const city = this.deps.cities[cityId];
    if (city) setText(this.elements.cityNote, `${city.name}: ${city.description}`);
    cityPicker?.querySelectorAll<HTMLButtonElement>("[data-city-id]").forEach((card) => {
      card.setAttribute("aria-checked", String(card.dataset.cityId === cityId));
    });
  }

  /** 안내판을 연다. 한 번에 하나만 열리고, 브라우저 뒤로가기로 닫히도록 기록을 쌓는다. */
  openSheet(name: string | null) {
    const wasOpen = Boolean(this.elements.startScreen?.querySelector("[data-title-panel]:not([hidden])"));
    if (name && !wasOpen) this.deps.history.pushState({ titleSheet: name }, "");
    if (!name && wasOpen && (this.deps.history.state as { titleSheet?: string } | null)?.titleSheet) {
      this.deps.history.back();
      return;
    }
    this.showSheet(name);
  }

  showSheet(name: string | null) {
    const { startScreen } = this.elements;
    startScreen?.querySelectorAll<HTMLElement>("[data-title-panel]").forEach((panel) => (panel.hidden = panel.dataset.titlePanel !== name));
    startScreen?.querySelectorAll<HTMLElement>("[data-title-open]").forEach((item) => item.setAttribute("aria-expanded", String(item.dataset.titleOpen === name)));
  }

  closeSheetFromHistory() {
    if (this.elements.startScreen?.querySelector("[data-title-panel]:not([hidden])")) this.showSheet(null);
  }

  handleEscape() {
    const { startScreen } = this.elements;
    if (startScreen && !startScreen.hidden && startScreen.querySelector("[data-title-panel]:not([hidden])")) this.openSheet(null);
  }

  async openSaveEditor(slotId: string) {
    const { saveEditorDialog } = this.elements;
    if (!slotId || !saveEditorDialog) return;
    try {
      if (this.deps.isActiveSlot(slotId)) await this.deps.flushActiveSlot();
      const loaded = await this.deps.readSlot(slotId);
      if (!loaded) throw new Error("Save metadata is missing");
      this.editingSaveSlotId = slotId;
      const { meta } = loaded;
      if (this.elements.saveEditorNameInput) this.elements.saveEditorNameInput.value = meta.slotName;
      if (this.elements.saveEditorModeSelect) this.elements.saveEditorModeSelect.value = meta.mode;
      if (this.elements.saveEditorDifficultySelect) this.elements.saveEditorDifficultySelect.value = meta.difficulty;
      if (this.elements.saveEditorNetworkTitleInput) this.elements.saveEditorNetworkTitleInput.value = meta.networkTitle ?? "";
      setText(this.elements.saveEditorCityReadout, this.deps.cities[meta.cityId]?.name ?? "알 수 없는 도시");
      if (this.elements.saveEditorError) this.elements.saveEditorError.hidden = true;
      saveEditorDialog.hidden = false;
      requestAnimationFrame(() => {
        this.elements.saveEditorNameInput?.focus();
        this.elements.saveEditorNameInput?.select();
      });
    } catch (error) {
      this.deps.reportError(error);
      this.deps.showError("세이브 정보를 불러오지 못했습니다. 저장 공간 상태를 확인한 뒤 다시 시도해 주세요.");
    }
  }

  closeSaveEditor() {
    if (this.elements.saveEditorDialog) this.elements.saveEditorDialog.hidden = true;
    this.editingSaveSlotId = null;
    if (this.elements.saveEditorError) this.elements.saveEditorError.hidden = true;
  }

  async saveEditedSlot() {
    const slotId = this.editingSaveSlotId;
    const slotName = this.elements.saveEditorNameInput?.value.trim() ?? "";
    if (!slotId || !this.elements.saveEditorForm) return;
    if (!slotName) {
      if (this.elements.saveEditorError) {
        setText(this.elements.saveEditorError, "세이브 이름을 입력해 주세요.");
        this.elements.saveEditorError.hidden = false;
      }
      this.elements.saveEditorNameInput?.focus();
      return;
    }
    const mode: TitleMenuMode = this.elements.saveEditorModeSelect?.value === "career" ? "career" : "sandbox";
    const difficultyValue = this.elements.saveEditorDifficultySelect?.value;
    const difficulty: TitleMenuDifficulty = difficultyValue === "easy" || difficultyValue === "hard" ? difficultyValue : "normal";
    const networkTitle = this.elements.saveEditorNetworkTitleInput?.value.trim() ?? "";
    if (this.elements.submitSaveEditorButton) this.elements.submitSaveEditorButton.disabled = true;
    try {
      await persistEditedSlot({ slotId, slotName, mode, difficulty, networkTitle }, {
        isActiveSlot: this.deps.isActiveSlot,
        flushActiveSlot: this.deps.flushActiveSlot,
        readSlot: this.deps.readSlot,
        buildMeta: this.deps.buildMeta,
        updateSlot: this.deps.updateSlot,
        applyActiveMeta: this.deps.applyActiveMeta,
        refreshSlots: this.deps.refreshSlots,
        refreshViews: this.deps.refreshViews,
        setStatus: this.deps.setStatus,
        closeEditor: () => this.closeSaveEditor(),
        notifySuccess: this.deps.notifySaveEdited,
      });
    } catch (error) {
      this.deps.reportError(error);
      if (this.elements.saveEditorError) {
        setText(this.elements.saveEditorError, "변경사항을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        this.elements.saveEditorError.hidden = false;
      }
    } finally {
      if (this.elements.submitSaveEditorButton) this.elements.submitSaveEditorButton.disabled = false;
    }
  }

  requestSlotDeletion(slotId: string, slotName: string) {
    if (!slotId) return;
    const isActiveSlot = this.deps.isActiveSlot(slotId);
    this.deps.openDeleteConfirm(
      `“${slotName}” 세이브를 삭제할까요?`,
      isActiveSlot
        ? "현재 플레이 중인 세이브입니다. 노선, 계획, 시설, 운영 기록을 삭제하고 시작 화면으로 돌아갑니다. 삭제 후 복구할 수 없습니다."
        : "노선, 계획, 시설, 운영 기록을 포함한 이 세이브는 삭제 후 복구할 수 없습니다.",
      "세이브 삭제",
      () => void this.deleteSlot(slotId),
    );
  }

  async deleteSlot(slotId: string) {
    await deleteSaveSlotFlow(slotId, {
      wasActiveSlot: this.deps.isActiveSlot(slotId),
      getActiveSlotId: this.deps.getActiveSlotId,
      cancelActiveSession: this.deps.cancelActiveSession,
      removeSlot: this.deps.removeSlot,
      discardActiveSession: this.deps.discardActiveSession,
      showStartScreen: () => {
        if (this.elements.startScreen) this.elements.startScreen.hidden = false;
      },
      refreshSlots: this.deps.refreshSlots,
      refreshViews: this.deps.refreshViews,
      notifyDeleted: () => {
        this.deps.showToast("세이브를 삭제했습니다.");
        this.deps.playFeedback("confirm");
      },
      restoreActiveSession: this.deps.restoreActiveSession,
      reportError: (error) => {
        this.deps.reportError(error);
        this.deps.showError("세이브를 삭제하지 못했습니다. 저장 공간 상태를 확인한 뒤 다시 시도해 주세요.");
      },
    });
  }

  private bind() {
    const { startScreen, continueButton, newGameButton, saveEditorDialog } = this.elements;

    startScreen?.addEventListener("click", (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>("[data-title-open], [data-title-close], [data-title-settings]");
      if (!target) return;
      if (target.dataset.titleOpen) this.openSheet(target.dataset.titleOpen);
      else if (target.hasAttribute("data-title-close")) this.openSheet(null);
      else this.deps.openSettings();
    });

    this.deps.windowTarget.addEventListener("popstate", () => this.closeSheetFromHistory());
    this.deps.documentTarget.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === "Escape") this.handleEscape();
    });

    continueButton?.addEventListener("click", () => {
      const latest = selectLatestSlot(this.deps.getSlots());
      if (latest) this.deps.loadSlot(latest.slotId);
    });

    newGameButton?.addEventListener("click", () => {
      const mode = (this.elements.modeSelect?.value as TitleMenuMode) || "sandbox";
      const difficulty = this.elements.difficultySelect?.value || "normal";
      const cityId = this.elements.citySelect?.value || "seoul";
      const city = this.deps.cities[cityId];
      this.deps.createNewGame({ mode, difficulty, cityId, slotName: this.elements.slotNameInput?.value || `${city?.name ?? "새"} 계획` });
    });

    const setupFields = startScreen ? Array.from(startScreen.querySelectorAll<HTMLElement>("[data-choice-input]")) : [];
    setupFields.forEach((field) => {
      field.addEventListener("click", (event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-choice-value]");
        const inputId = field.dataset.choiceInput;
        const input = inputId ? startScreen?.querySelector<HTMLSelectElement>(`#${inputId}`) ?? null : null;
        const value = button?.dataset.choiceValue;
        if (!button || !input || !value || input.value === value) return;
        input.value = value;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    });

    this.elements.modeSelect?.addEventListener("change", () => {
      this.syncChoice(this.elements.modeSelect);
      this.syncSubsidyHints();
      this.renderCityOptions();
    });
    this.elements.difficultySelect?.addEventListener("change", () => this.syncChoice(this.elements.difficultySelect));
    this.elements.citySelect?.addEventListener("change", () => this.updateCityNote());
    this.elements.cityPicker?.addEventListener("click", (event) => {
      const card = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-city-id]");
      const cityId = card?.dataset.cityId;
      if (!cityId || card?.disabled || !this.elements.citySelect) return;
      this.elements.citySelect.value = cityId;
      this.updateCityNote();
    });

    this.syncChoice(this.elements.modeSelect);
    this.syncChoice(this.elements.difficultySelect);
    this.syncSubsidyHints();

    this.elements.closeSaveEditorButton?.addEventListener("click", () => this.closeSaveEditor());
    this.elements.cancelSaveEditorButton?.addEventListener("click", () => this.closeSaveEditor());
    this.elements.saveEditorForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.saveEditedSlot();
    });
    if (saveEditorDialog) bindBackdropDismiss(saveEditorDialog, () => this.closeSaveEditor());
  }

  private syncChoice(input: HTMLSelectElement | null) {
    if (!input) return;
    this.elements.startScreen?.querySelectorAll<HTMLElement>(`[data-choice-input="${input.id}"]`).forEach((field) => {
      field.querySelectorAll<HTMLButtonElement>("[data-choice-value]").forEach((button) => {
        button.setAttribute("aria-checked", String(button.dataset.choiceValue === input.value));
      });
    });
  }

  /** 국비 보조는 커리어에만 있으므로 샌드박스를 고르면 난이도 버튼의 보조율 줄을 숨긴다. */
  private syncSubsidyHints() {
    const sandbox = (this.elements.modeSelect?.value ?? "sandbox") === "sandbox";
    this.elements.startScreen?.querySelectorAll<HTMLElement>(".game-start__subsidy").forEach((item) => (item.hidden = sandbox));
  }
}

function setText(element: HTMLElement | null, value: string) {
  if (element) element.textContent = value;
}
