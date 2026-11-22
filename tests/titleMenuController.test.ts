import { describe, expect, it, vi } from "vitest";
import {
  buildSlotView,
  deleteSaveSlotFlow,
  EMPTY_SLOT_LIST_HTML,
  formatContinueSlotMeta,
  formatSlotCount,
  formatSlotMode,
  renderSlotListHtml,
  selectLatestSlot,
  TitleMenuController,
  type TitleMenuMeta,
  type TitleMenuSlot,
} from "../src/ui/titleMenuController";
import { formatDate } from "../src/ui/displayFormatters";

function slot(overrides: Partial<TitleMenuSlot> = {}): TitleMenuSlot {
  return {
    slotId: "slot-1",
    slotName: "서울 계획",
    mode: "career",
    difficulty: "normal",
    cityId: "seoul",
    cash: 1200,
    updatedAt: 1_700_000_000_000,
    playTimeSeconds: 3_600,
    bankrupt: false,
    routeCount: 3,
    stationCount: 12,
    ...overrides,
  };
}

const cities = { seoul: { name: "서울" }, busan: { name: "부산" } };
const difficulties = { easy: { label: "쉬움" }, normal: { label: "보통" } };

describe("title menu slot helpers", () => {
  it("selects the most recently saved slot regardless of list order", () => {
    const older = slot({ slotId: "old", updatedAt: 10 });
    const newest = slot({ slotId: "new", updatedAt: 30 });
    const middle = slot({ slotId: "mid", updatedAt: 20 });

    expect(selectLatestSlot([older, newest, middle])?.slotId).toBe("new");
    expect(selectLatestSlot([])).toBeNull();
  });

  it("keeps the first slot when two saves share the newest time", () => {
    const first = slot({ slotId: "first", updatedAt: 20 });
    const second = slot({ slotId: "second", updatedAt: 20 });

    expect(selectLatestSlot([first, second])?.slotId).toBe("first");
  });

  it("labels the continue button with the latest slot or the empty state", () => {
    expect(formatContinueSlotMeta(null)).toBe("저장된 세이브 없음");
    expect(formatContinueSlotMeta(slot({ slotName: "부산 1호선" }))).toBe(`부산 1호선 · ${formatDate(1_700_000_000_000)}`);
    expect(formatSlotCount(0)).toBe("");
    expect(formatSlotCount(4)).toBe("세이브 4개");
    expect(formatSlotMode("sandbox")).toBe("샌드박스");
    expect(formatSlotMode("career")).toBe("커리어");
  });

  it("builds the slot summary line and tag labels from config fallbacks", () => {
    const view = buildSlotView(slot({ bankrupt: true }), cities, difficulties);

    expect(view.cityLabel).toBe("서울");
    expect(view.modeLabel).toBe("커리어");
    expect(view.difficultyLabel).toBe("보통");
    expect(view.cashText).toBe("1,200억");
    expect(view.bankrupt).toBe(true);
    expect(view.detailText).toBe(`노선 3개 · 역 12개 · 플레이 1시간 · ${formatDate(1_700_000_000_000)} 저장`);

    const unknown = buildSlotView(slot({ cityId: "unknown", difficulty: "hard" }), cities, difficulties);
    expect(unknown.cityLabel).toBe("도시");
    expect(unknown.difficultyLabel).toBe("보통");
    expect(unknown.bankrupt).toBe(false);
  });

  it("renders slots in list order with escaped names and stable hooks", () => {
    const html = renderSlotListHtml(
      [slot({ slotId: "a", slotName: "<b>첫째</b>" }), slot({ slotId: "b", slotName: "둘째" })],
      cities,
      difficulties,
    );

    expect(html.indexOf('data-slot-id="a"')).toBeLessThan(html.indexOf('data-slot-id="b"'));
    expect(html).not.toContain("<b>첫째</b>");
    expect(html).toContain("&lt;b&gt;첫째&lt;/b&gt;");
    expect(html).toContain('data-edit-slot-id="a"');
    expect(html).toContain('data-delete-slot-id="b"');
    expect(html).toContain('data-slot-name="둘째"');
    expect(html).toContain("노선 3개 · 역 12개");
  });
});

function deleteDeps(overrides: Partial<Parameters<typeof deleteSaveSlotFlow>[1]> = {}) {
  const order: string[] = [];
  const deps = {
    wasActiveSlot: false,
    getActiveSlotId: () => undefined as string | undefined,
    cancelActiveSession: () => order.push("cancel"),
    removeSlot: async (slotId: string) => { order.push(`remove:${slotId}`); },
    discardActiveSession: () => order.push("discard"),
    showStartScreen: () => order.push("show-start"),
    refreshSlots: async () => { order.push("refresh"); },
    refreshViews: () => order.push("views"),
    notifyDeleted: () => order.push("notify"),
    restoreActiveSession: () => order.push("restore"),
    reportError: (_error: unknown) => order.push("error"),
    ...overrides,
  };
  return { deps, order };
}

describe("deleteSaveSlotFlow", () => {
  it("removes an inactive save and refreshes the lists after it", async () => {
    const { deps, order } = deleteDeps();

    await expect(deleteSaveSlotFlow("slot-2", deps)).resolves.toBe(true);

    expect(order).toEqual(["remove:slot-2", "refresh", "views", "notify"]);
  });

  it("stops the active session first and clears the world only after the save is gone", async () => {
    const { deps, order } = deleteDeps({ wasActiveSlot: true, getActiveSlotId: () => "slot-1" });

    await expect(deleteSaveSlotFlow("slot-1", deps)).resolves.toBe(true);

    expect(order).toEqual([
      "cancel", "remove:slot-1", "discard", "show-start", "refresh", "views", "notify",
    ]);
  });

  it("restores the active session and skips refreshes when the removal fails", async () => {
    const { deps, order } = deleteDeps({
      wasActiveSlot: true,
      getActiveSlotId: () => "slot-1",
      removeSlot: async () => { order.push("remove"); throw new Error("disk full"); },
    });

    await expect(deleteSaveSlotFlow("slot-1", deps)).resolves.toBe(false);

    expect(order).toEqual(["cancel", "remove", "restore", "error"]);
  });

  it("does not reset a game loaded while the deletion was pending", async () => {
    let currentSlotId: string | undefined = "slot-1";
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { deps, order } = deleteDeps({
      wasActiveSlot: true,
      getActiveSlotId: () => currentSlotId,
      removeSlot: async (slotId: string) => { order.push(`remove:${slotId}`); await gate; },
    });

    const pending = deleteSaveSlotFlow("slot-1", deps);
    // 기다리는 사이 다른 세이브를 불러온다.
    currentSlotId = "slot-2";
    release();
    await expect(pending).resolves.toBe(true);

    expect(order).toEqual(["cancel", "remove:slot-1", "refresh", "views", "notify"]);
  });

  it("still resets the world when cancel cleared the session flag but the slot is unchanged", async () => {
    let hasActiveGameSession = true;
    const { deps, order } = deleteDeps({
      wasActiveSlot: true,
      getActiveSlotId: () => "slot-1",
      cancelActiveSession: () => { hasActiveGameSession = false; order.push("cancel"); },
    });

    await expect(deleteSaveSlotFlow("slot-1", deps)).resolves.toBe(true);

    // 자동 저장은 멈췄지만 세션의 슬롯은 그대로이므로 월드는 초기화한다.
    expect(hasActiveGameSession).toBe(false);
    expect(order).toEqual(["cancel", "remove:slot-1", "discard", "show-start", "refresh", "views", "notify"]);
  });

  it("does not touch the session when an inactive save removal fails", async () => {
    const { deps, order } = deleteDeps({
      removeSlot: async () => { order.push("remove"); throw new Error("disk full"); },
    });

    await expect(deleteSaveSlotFlow("slot-2", deps)).resolves.toBe(false);

    expect(order).toEqual(["remove", "error"]);
  });

  it("ignores an empty slot id", async () => {
    const { deps, order } = deleteDeps();

    await expect(deleteSaveSlotFlow("", deps)).resolves.toBe(false);
    expect(order).toEqual([]);
  });
});

class FakeElement extends EventTarget {
  hidden = false;
  disabled = false;
  textContent = "";
  innerHTML = "";
  value = "";
  id = "";
  dataset: Record<string, string> = {};
  children: Record<string, FakeElement[]> = {};
  querySelectorAll(selector: string) {
    return (this.children[selector] ?? []) as unknown as NodeListOf<HTMLButtonElement>;
  }
  querySelector(selector: string) {
    return (this.children[selector]?.[0] ?? null) as unknown as HTMLElement | null;
  }
  setAttribute() {}
  focus() {}
  select() {}
}

function filledSlot(overrides: Partial<TitleMenuSlot> = {}): TitleMenuSlot {
  return {
    slotId: "slot-1", slotName: "서울 계획", mode: "career", difficulty: "normal", cityId: "seoul",
    cash: 10, updatedAt: 100, playTimeSeconds: 60, bankrupt: false, routeCount: 1, stationCount: 2,
    ...overrides,
  };
}

function mountController(slots: TitleMenuSlot[], mode = "sandbox") {
  const slotList = new FakeElement();
  const continueButton = new FakeElement();
  continueButton.disabled = true;
  const continueSlotMeta = new FakeElement();
  const loadSlotCount = new FakeElement();
  const modeSelect = new FakeElement();
  modeSelect.value = mode;
  const citySelect = new FakeElement();
  citySelect.value = "busan";
  const cityPicker = new FakeElement();
  const cityNote = new FakeElement();
  const startScreen = new FakeElement();
  startScreen.hidden = true;
  const loadSlot = vi.fn();
  const controller = new TitleMenuController<unknown, TitleMenuMeta>({
    startScreen: startScreen as unknown as HTMLElement,
    slotList: slotList as unknown as HTMLElement,
    continueButton: continueButton as unknown as HTMLButtonElement,
    continueSlotMeta: continueSlotMeta as unknown as HTMLElement,
    loadSlotCount: loadSlotCount as unknown as HTMLElement,
    modeSelect: modeSelect as unknown as HTMLSelectElement,
    difficultySelect: null,
    citySelect: citySelect as unknown as HTMLSelectElement,
    cityPicker: cityPicker as unknown as HTMLElement,
    cityNote: cityNote as unknown as HTMLElement,
    slotNameInput: null,
    newGameButton: null,
    saveEditorDialog: null,
    saveEditorForm: null,
    closeSaveEditorButton: null,
    cancelSaveEditorButton: null,
    submitSaveEditorButton: null,
    saveEditorNameInput: null,
    saveEditorModeSelect: null,
    saveEditorDifficultySelect: null,
    saveEditorNetworkTitleInput: null,
    saveEditorCityReadout: null,
    saveEditorError: null,
  }, {
    getSlots: () => slots,
    cities: {
      seoul: { name: "서울", description: "수도권", demandMultiplier: 1.2, constructionMultiplier: 1 },
      busan: { name: "부산", description: "해안", demandMultiplier: 1, constructionMultiplier: 1.1 },
    },
    difficulties,
    getUnlockedCityIds: () => ["seoul"],
    createNewGame: vi.fn(),
    loadSlot,
    openSettings: vi.fn(),
    isActiveSlot: () => false,
    flushActiveSlot: async () => {},
    readSlot: async () => null,
    buildMeta: (meta) => meta,
    updateSlot: async () => {},
    applyActiveMeta: vi.fn(),
    refreshSlots: async () => {},
    refreshViews: vi.fn(),
    setStatus: vi.fn(),
    notifySaveEdited: vi.fn(),
    removeSlot: async () => {},
    cancelActiveSession: vi.fn(),
    discardActiveSession: vi.fn(),
    restoreActiveSession: vi.fn(),
    openDeleteConfirm: vi.fn(),
    showToast: vi.fn(),
    playFeedback: vi.fn(),
    showError: vi.fn(),
    reportError: vi.fn(),
    history: { pushState: vi.fn(), back: vi.fn(), state: null },
    windowTarget: new EventTarget() as unknown as { addEventListener(type: string, listener: (event: any) => void): void },
    documentTarget: new EventTarget() as unknown as { addEventListener(type: string, listener: (event: any) => void): void },
  });
  return { controller, slotList, continueButton, continueSlotMeta, loadSlotCount, citySelect, cityPicker, cityNote, loadSlot };
}

describe("TitleMenuController", () => {
  it("disables continue and shows the empty hint when no save exists", () => {
    const { controller, slotList, continueButton, continueSlotMeta, loadSlotCount } = mountController([]);

    controller.render();

    expect(slotList.innerHTML).toBe(EMPTY_SLOT_LIST_HTML);
    expect(continueButton.disabled).toBe(true);
    expect(continueSlotMeta.textContent).toBe("저장된 세이브 없음");
    expect(loadSlotCount.textContent).toBe("");
  });

  it("enables continue for the newest save even when the list is not sorted", () => {
    const { controller, slotList, continueButton, continueSlotMeta, loadSlotCount, loadSlot } = mountController([
      filledSlot({ slotId: "old", slotName: "이전", updatedAt: 10 }),
      filledSlot({ slotId: "new", slotName: "최근", updatedAt: 30 }),
    ]);

    controller.render();

    expect(continueButton.disabled).toBe(false);
    expect(continueSlotMeta.textContent).toBe(`최근 · ${formatDate(30)}`);
    expect(loadSlotCount.textContent).toBe("세이브 2개");
    expect(slotList.innerHTML.indexOf('data-slot-id="old"')).toBeLessThan(slotList.innerHTML.indexOf('data-slot-id="new"'));

    continueButton.dispatchEvent(new Event("click"));

    expect(loadSlot).toHaveBeenCalledWith("new");
  });

  it("locks cities the current mode has not unlocked and keeps the first city selected", () => {
    const { controller, citySelect, cityPicker, cityNote } = mountController([], "career");

    controller.renderCityOptions();

    expect(citySelect.value).toBe("seoul");
    expect(citySelect.innerHTML).toContain('<option value="busan" disabled>부산 잠김</option>');
    expect(cityPicker.innerHTML).toContain('data-city-id="busan" role="radio" aria-checked="false" disabled');
    expect(cityNote.textContent).toBe("서울: 수도권");
  });
});

