/**
 * 설정 대화상자: 열고 닫기, 설정 컨트롤의 변경 처리, 현재 설정을 화면에 반영하기.
 *
 * 컨트롤의 값·비활성 상태와 토글/선택 이벤트 연결, 바깥 누름으로 닫기, 지도 테마·열차 모양·화면 방향·성능 모드처럼
 * 게임 화면 쪽에 미치는 효과의 호출 순서만 소유한다. 설정 값의 저장과 실제 게임 상태 변경은 주입받은 콜백이 맡는다
 * (이 모듈은 게임 상태를 모른다). `updateSettings`가 저장한 뒤 이 컨트롤러의 applySettingsToUi를 다시 부르는 흐름은
 * 부르는 쪽(main.ts)이 연결한다.
 */
import type { MapTheme } from "../design/theme.ts";
import { normalizeMapTheme } from "../design/theme.ts";
import type { TrainSymbolStyle } from "../map/trainRenderer.ts";
import type { ScreenOrientationSetting } from "./gameShellHtml.ts";

/** 설정 대화상자가 읽고 쓰는 설정 값(게임 설정과 같은 모양). */
export type SettingsDialogState = {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  performanceMode: "balanced" | "battery";
  reducedMotion: boolean;
  sandboxConstructionTime: boolean;
  autoStationNaming: boolean;
  autoSaveEnabled: boolean;
  autoSaveIntervalSeconds: 30 | 60 | 180 | 300;
  mapTheme: MapTheme;
  trainStyle: TrainSymbolStyle;
  screenOrientation: ScreenOrientationSetting;
};

export type SettingsDialogElements = {
  dialog: HTMLElement | null;
  closeButton: HTMLButtonElement | null;
  soundToggle: HTMLInputElement | null;
  hapticsToggle: HTMLInputElement | null;
  performanceSelect: HTMLSelectElement | null;
  mapThemeSelect: HTMLSelectElement | null;
  trainStyleSelect: HTMLSelectElement | null;
  screenOrientationSelect: HTMLSelectElement | null;
  reducedMotionToggle: HTMLInputElement | null;
  sandboxConstructionTimeToggle: HTMLInputElement | null;
  autoStationNamingToggle: HTMLInputElement | null;
  autoSaveToggle: HTMLInputElement | null;
  autoSaveIntervalSelect: HTMLSelectElement | null;
  clearCacheButton: HTMLButtonElement | null;
};

export type SettingsDialogDependencies = {
  getSettings: () => SettingsDialogState;
  /** 값을 저장하고 applySettingsToUi를 다시 부른다(호출한 쪽이 연결). */
  updateSettings: (patch: Partial<SettingsDialogState>) => void;
  /** 문서 테마 토큰·지도 레이어 색을 새 테마로 다시 칠한다. */
  applyDocumentTheme: () => void;
  applyScreenOrientation: () => void | Promise<unknown>;
  /** 열차 기호를 새 모양으로 다시 그린다. */
  onTrainStyleChanged: () => void;
  /** 테마 토큰으로 칠한 지도 기호를 새 테마로 다시 그린다. */
  onMapThemeChanged: () => void;
  refreshCacheReadout: () => void | Promise<unknown>;
  clearMapCache: () => void | Promise<unknown>;
  playFeedback: (kind: "select") => void;
  /** 열차 모양 선택지(지도 렌더러와 같은 목록) */
  trainSymbolStyles: readonly TrainSymbolStyle[];
  /** 화면 방향 선택지(화면 셸과 같은 목록) */
  screenOrientationSettings: readonly ScreenOrientationSetting[];
  /** 설정 대화상자 밖(문서 body)에 붙는 표시 */
  root: HTMLElement;
  bindBackdropDismiss: (dialog: HTMLElement, close: () => void) => unknown;
};

export class SettingsDialogController {
  private installed = false;

  constructor(
    private readonly elements: SettingsDialogElements,
    private readonly deps: SettingsDialogDependencies,
  ) {}

  /** 현재 설정을 컨트롤과 문서 표시에 반영한다. */
  applySettingsToUi() {
    const settings = this.deps.getSettings();
    const {
      soundToggle, hapticsToggle, performanceSelect, mapThemeSelect, trainStyleSelect,
      screenOrientationSelect, reducedMotionToggle, sandboxConstructionTimeToggle,
      autoStationNamingToggle, autoSaveToggle, autoSaveIntervalSelect,
    } = this.elements;
    this.deps.applyDocumentTheme();
    this.deps.root.dataset.performance = settings.performanceMode;
    this.deps.root.classList.toggle("reduced-motion", settings.reducedMotion);
    if (soundToggle) soundToggle.checked = settings.soundEnabled;
    if (hapticsToggle) hapticsToggle.checked = settings.hapticsEnabled;
    if (performanceSelect) performanceSelect.value = settings.performanceMode;
    if (mapThemeSelect) mapThemeSelect.value = settings.mapTheme;
    if (trainStyleSelect) trainStyleSelect.value = settings.trainStyle;
    if (screenOrientationSelect) screenOrientationSelect.value = settings.screenOrientation;
    if (reducedMotionToggle) reducedMotionToggle.checked = settings.reducedMotion;
    if (sandboxConstructionTimeToggle) sandboxConstructionTimeToggle.checked = settings.sandboxConstructionTime;
    if (autoStationNamingToggle) autoStationNamingToggle.checked = settings.autoStationNaming;
    if (autoSaveToggle) autoSaveToggle.checked = settings.autoSaveEnabled;
    if (autoSaveIntervalSelect) {
      autoSaveIntervalSelect.value = String(settings.autoSaveIntervalSeconds);
      autoSaveIntervalSelect.disabled = !settings.autoSaveEnabled;
    }
  }

  open() {
    const { dialog } = this.elements;
    if (!dialog) return;
    this.applySettingsToUi();
    dialog.hidden = false;
    void this.deps.refreshCacheReadout();
    this.deps.playFeedback("select");
  }

  close() {
    const { dialog } = this.elements;
    if (dialog) dialog.hidden = true;
  }

  /** 닫기 버튼·바깥 누름·각 컨트롤의 변경을 연결한다. 두 번 불러도 한 번만 연결한다. */
  install() {
    if (this.installed) return;
    this.installed = true;
    const {
      dialog, closeButton, soundToggle, hapticsToggle, performanceSelect, mapThemeSelect, trainStyleSelect,
      screenOrientationSelect, reducedMotionToggle, sandboxConstructionTimeToggle, autoStationNamingToggle,
      autoSaveToggle, autoSaveIntervalSelect, clearCacheButton,
    } = this.elements;
    const update = (patch: Partial<SettingsDialogState>) => this.deps.updateSettings(patch);

    closeButton?.addEventListener("click", () => this.close());
    if (dialog) this.deps.bindBackdropDismiss(dialog, () => this.close());
    soundToggle?.addEventListener("change", () => update({ soundEnabled: Boolean(soundToggle.checked) }));
    hapticsToggle?.addEventListener("change", () => update({ hapticsEnabled: Boolean(hapticsToggle.checked) }));
    performanceSelect?.addEventListener("change", () =>
      update({ performanceMode: performanceSelect.value === "battery" ? "battery" : "balanced" }),
    );
    trainStyleSelect?.addEventListener("change", () => {
      const style = this.deps.trainSymbolStyles.find((item) => item === trainStyleSelect.value) ?? "capsule";
      update({ trainStyle: style });
      this.deps.onTrainStyleChanged();
    });
    screenOrientationSelect?.addEventListener("change", () => {
      const mode = this.deps.screenOrientationSettings.find((item) => item === screenOrientationSelect.value) ?? "auto";
      update({ screenOrientation: mode });
      void this.deps.applyScreenOrientation();
    });
    mapThemeSelect?.addEventListener("change", () => {
      update({ mapTheme: normalizeMapTheme(mapThemeSelect.value) });
      // 테마 토큰으로 칠하는 지도 기호를 새 테마 색으로 다시 그린다. 렌더러는 바뀐 객체만 다시 칠하므로 비우고 전체 갱신한다.
      this.deps.onMapThemeChanged();
    });
    reducedMotionToggle?.addEventListener("change", () => update({ reducedMotion: Boolean(reducedMotionToggle.checked) }));
    sandboxConstructionTimeToggle?.addEventListener("change", () =>
      update({ sandboxConstructionTime: Boolean(sandboxConstructionTimeToggle.checked) }),
    );
    autoStationNamingToggle?.addEventListener("change", () =>
      update({ autoStationNaming: Boolean(autoStationNamingToggle.checked) }),
    );
    autoSaveToggle?.addEventListener("change", () => update({ autoSaveEnabled: Boolean(autoSaveToggle.checked) }));
    autoSaveIntervalSelect?.addEventListener("change", () => {
      const value = Number(autoSaveIntervalSelect.value);
      const interval = ([30, 60, 180, 300].includes(value) ? value : 30) as SettingsDialogState["autoSaveIntervalSeconds"];
      update({ autoSaveIntervalSeconds: interval });
    });
    clearCacheButton?.addEventListener("click", () => void this.deps.clearMapCache());
  }
}
