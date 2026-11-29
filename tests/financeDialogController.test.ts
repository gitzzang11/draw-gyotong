import { describe, expect, it, vi } from "vitest";
import type { EconomyState, StatisticsState } from "../src/domain/financeStateTypes";
import { formatCost, formatSignedCost } from "../src/ui/displayFormatters";
import {
  FinanceDialogController,
  type FinanceDialogDependencies,
  type FinanceDialogElements,
  type FinanceForecast,
} from "../src/ui/financeDialogController";

class FakeElement extends EventTarget {
  hidden = false;
  disabled = false;
  value = "";
  textContent = "";
  innerHTML = "";
  private readonly classes = new Set<string>();
  private readonly attributes = new Map<string, string>();
  readonly classList = {
    toggle: (token: string, force?: boolean) => {
      const on = force ?? !this.classes.has(token);
      if (on) this.classes.add(token);
      else this.classes.delete(token);
      return on;
    },
    contains: (token: string) => this.classes.has(token),
  };

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }

  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
}

class FakeDialogManager {
  readonly opened: string[] = [];
  readonly closed: string[] = [];
  private readonly bound = new Set<string>();

  constructor(private readonly dialog: FakeElement) {}

  open(kind: string) {
    this.opened.push(kind);
    this.dialog.hidden = false;
    return true;
  }

  close(kind: string) {
    this.closed.push(kind);
    this.dialog.hidden = true;
  }

  bind(
    kind: string,
    key: string,
    target: EventTarget,
    type: keyof GlobalEventHandlersEventMap,
    handler: (event: Event) => void,
  ) {
    const id = `${kind}:${key}`;
    if (this.bound.has(id)) return false;
    this.bound.add(id);
    target.addEventListener(type, handler);
    return true;
  }
}

const forecast: FinanceForecast = {
  crowding: 0.8,
  waitMin: 4,
  satisfaction: 75,
  demand: 54000,
  revenue: 120,
  expenses: 30,
  netProfit: 90,
  segmentCongestion: [],
  routeSummaries: [],
  groupMetrics: [],
  captureRate: 0.6,
};

const baseEconomy: EconomyState = {
  cash: 18000,
  fare: 1450,
  autoFare: false,
  revenue: 120,
  maintenance: 30,
  constructionSpent: 0,
  trainSpent: 0,
  loanBalance: 9000,
  satisfaction: 70,
  demand: 54321,
};

const statistics: StatisticsState = { totalPassengers: 0, totalLoanRepaid: 0, dailyRecords: [] };

type Decision = {
  message: string;
  warning: string;
  confirmLabel: string;
  action: () => void;
  intent: "danger" | "build";
  title?: string;
};

function mount(options: {
  economy?: Partial<EconomyState>;
  mode?: "career" | "sandbox";
  repayment?: number;
  bankrupt?: boolean;
} = {}) {
  const economy: EconomyState = { ...baseEconomy, ...options.economy };
  let mode = options.mode ?? "career";
  let bankrupt = options.bankrupt ?? false;
  let repayment = options.repayment ?? 4500;

  const elements = {
    dialog: new FakeElement(),
    cashReadout: new FakeElement(),
    dailyNetReadout: new FakeElement(),
    loanReadout: new FakeElement(),
    demandReadout: new FakeElement(),
    loanNote: new FakeElement(),
    forecastContent: new FakeElement(),
    fareInput: new FakeElement(),
    autoFareButton: new FakeElement(),
    loanButton: new FakeElement(),
    repayButton: new FakeElement(),
    statisticsButton: new FakeElement(),
    bankruptcyWarning: new FakeElement(),
  };
  const dialogManager = new FakeDialogManager(elements.dialog);
  const decisions: Decision[] = [];
  const deps: FinanceDialogDependencies = {
    getEconomy: () => economy,
    setEconomy: (next) => Object.assign(economy, next),
    getStatistics: () => statistics,
    getGameMode: () => mode,
    loanPrincipal: 9000,
    currentLoanInterestRate: () => 0.055,
    currentLoanMonthlyPayment: () => 206,
    nextRepaymentAmount: () => repayment,
    takeLoan: vi.fn(),
    repayLoan: vi.fn(),
    calculateAutoFare: vi.fn(() => 1600),
    calculateDemandResponsiveForecast: vi.fn(() => forecast),
    renderOperatingForecastComparison: vi.fn(() => "<section>forecast</section>"),
    formatCost,
    formatSignedCost,
    formatCash: formatSignedCost,
    updateEconomyHud: vi.fn(),
    requestStateSave: vi.fn(),
    openDecisionDialog: vi.fn((message, warning, confirmLabel, action, intent, title) => {
      decisions.push({ message, warning, confirmLabel, action, intent, title });
    }),
    openStatisticsScreen: vi.fn(),
    playFeedback: vi.fn(),
    isBankrupt: () => bankrupt,
    dialogManager,
  };
  const controller = new FinanceDialogController(
    elements as unknown as FinanceDialogElements,
    deps,
  );
  controller.install();

  const click = (element: FakeElement) => element.dispatchEvent(new Event("click"));
  const change = (element: FakeElement, value: string) => {
    element.value = value;
    element.dispatchEvent(new Event("change"));
  };

  return {
    controller,
    elements,
    deps,
    dialogManager,
    decisions,
    economy,
    click,
    change,
    setMode: (next: typeof mode) => { mode = next; },
    setBankrupt: (next: boolean) => { bankrupt = next; },
    setRepayment: (next: number) => { repayment = next; },
  };
}

describe("FinanceDialogController", () => {
  it("applies readouts, forecast and feedback when opened", () => {
    const harness = mount();

    harness.controller.open();

    expect(harness.dialogManager.opened).toEqual(["finance"]);
    expect(harness.elements.dialog.hidden).toBe(false);
    expect(harness.elements.cashReadout.textContent).toBe("18,000억");
    expect(harness.elements.dailyNetReadout.textContent).toBe("90억");
    expect(harness.elements.loanReadout.textContent).toBe("9,000억");
    expect(harness.elements.demandReadout.textContent).toBe("54,321 명");
    expect(harness.elements.loanNote.textContent).toBe(
      "대출 1건 9,000억 · 연 이자 5.5%. 다음 상환 4,500억. 실행 전에 금액과 실행 후 잔액을 확인합니다.",
    );
    expect(harness.elements.loanButton.disabled).toBe(false);
    expect(harness.elements.repayButton.disabled).toBe(false);
    expect(harness.elements.fareInput.value).toBe("1450");
    expect(harness.elements.autoFareButton.textContent).toBe("수동 운임 변경");
    expect(harness.elements.autoFareButton.getAttribute("aria-pressed")).toBe("false");
    expect(harness.elements.forecastContent.innerHTML).toBe("<section>forecast</section>");
    expect(harness.deps.calculateDemandResponsiveForecast).toHaveBeenCalledTimes(1);
    expect(harness.deps.renderOperatingForecastComparison).toHaveBeenCalledWith(forecast);
    expect(harness.deps.updateEconomyHud).toHaveBeenCalled();
    expect(harness.deps.playFeedback).toHaveBeenCalledWith("select");
  });

  it("opens the loan decision with the loan amounts and takes the loan on confirm", () => {
    const harness = mount();
    harness.controller.open();

    harness.click(harness.elements.loanButton);

    expect(harness.decisions).toHaveLength(1);
    expect(harness.decisions[0].message).toBe("9,000억을 대출할까요?");
    expect(harness.decisions[0].warning).toBe(
      "자금 18,000억 → 27,000억 · 대출 잔액 9,000억 → 18,000억 · 연 이자 5.5% · 월 상환 206억(20년)",
    );
    expect(harness.decisions[0].confirmLabel).toBe("9,000억 대출");
    expect(harness.decisions[0].intent).toBe("build");
    expect(harness.decisions[0].title).toBe("대출 확인");

    harness.decisions[0].action();

    expect(harness.deps.takeLoan).toHaveBeenCalledTimes(1);
    expect(harness.dialogManager.opened).toEqual(["finance", "finance"]);
    expect(harness.elements.dialog.hidden).toBe(false);
  });

  it("uses nextRepaymentAmount for the repayment decision and repays on confirm", () => {
    const harness = mount();
    harness.controller.open();

    harness.click(harness.elements.repayButton);

    expect(harness.decisions).toHaveLength(1);
    expect(harness.decisions[0].message).toBe("대출 4,500억을 상환할까요?");
    expect(harness.decisions[0].warning).toBe(
      "자금 18,000억 → 13,500억 · 대출 잔액 9,000억 → 4,500억",
    );
    expect(harness.decisions[0].confirmLabel).toBe("4,500억 상환");
    expect(harness.decisions[0].title).toBe("상환 확인");

    harness.decisions[0].action();

    expect(harness.deps.repayLoan).toHaveBeenCalledTimes(1);
    expect(harness.dialogManager.opened).toEqual(["finance", "finance"]);
  });

  it("does nothing for a zero repayment amount", () => {
    const harness = mount({ repayment: 0 });
    harness.controller.open();

    expect(harness.elements.repayButton.disabled).toBe(true);
    harness.click(harness.elements.repayButton);

    expect(harness.decisions).toHaveLength(0);
  });

  it("toggles auto fare, applies the calculated fare and requests a save", () => {
    const harness = mount();
    harness.controller.open();

    harness.click(harness.elements.autoFareButton);

    expect(harness.economy.autoFare).toBe(true);
    expect(harness.economy.fare).toBe(1600);
    expect(harness.deps.requestStateSave).toHaveBeenCalledTimes(1);
    expect(harness.elements.fareInput.value).toBe("1600");
    expect(harness.elements.autoFareButton.classList.contains("active")).toBe(true);
    expect(harness.elements.autoFareButton.getAttribute("aria-pressed")).toBe("true");
    expect(harness.elements.autoFareButton.textContent).toBe("자동 운임 적용 중");
  });

  it("clamps the dialog fare input and turns auto fare off", () => {
    const harness = mount();
    harness.controller.open();

    harness.change(harness.elements.fareInput, "5000");

    expect(harness.economy.fare).toBe(4200);
    expect(harness.economy.autoFare).toBe(false);
    expect(harness.deps.requestStateSave).toHaveBeenCalledTimes(1);
    expect(harness.elements.fareInput.value).toBe("4200");
  });

  it("ignores a non-numeric fare input", () => {
    const harness = mount();
    harness.controller.open();

    harness.change(harness.elements.fareInput, "abc");

    expect(harness.economy.fare).toBe(1450);
    expect(harness.deps.requestStateSave).not.toHaveBeenCalled();
  });

  it("closes the dialog before opening the statistics screen", () => {
    const harness = mount();
    harness.controller.open();

    harness.click(harness.elements.statisticsButton);

    expect(harness.dialogManager.closed).toEqual(["finance"]);
    expect(harness.elements.dialog.hidden).toBe(true);
    expect(harness.deps.openStatisticsScreen).toHaveBeenCalledTimes(1);
  });

  it("delegates close to the dialog manager", () => {
    const harness = mount();

    harness.controller.close();

    expect(harness.dialogManager.closed).toEqual(["finance"]);
    expect(harness.elements.dialog.hidden).toBe(true);
  });

  it("shows the bankruptcy warning only while bankrupt", () => {
    const harness = mount();

    harness.controller.renderReadouts();
    expect(harness.elements.bankruptcyWarning.hidden).toBe(true);
    expect(harness.elements.bankruptcyWarning.textContent).toBe("");

    harness.setBankrupt(true);
    harness.controller.renderReadouts();
    expect(harness.elements.bankruptcyWarning.hidden).toBe(false);
    expect(harness.elements.bankruptcyWarning.textContent).toBe("자금이 파산 한도 미만입니다.");

    harness.setBankrupt(false);
    harness.controller.renderReadouts();
    expect(harness.elements.bankruptcyWarning.hidden).toBe(true);
    expect(harness.elements.bankruptcyWarning.textContent).toBe("");
  });

  it("disables the loan button in sandbox mode", () => {
    const harness = mount({ mode: "sandbox" });

    harness.controller.renderReadouts();

    expect(harness.elements.loanButton.disabled).toBe(true);
    expect(harness.elements.loanNote.textContent).toBe("샌드박스에서는 대출이 필요하지 않습니다.");
  });

  it("does not duplicate listeners when opened repeatedly", () => {
    const harness = mount();

    harness.controller.open();
    harness.controller.open();
    harness.click(harness.elements.loanButton);

    expect(harness.decisions).toHaveLength(1);

    harness.controller.install();
    harness.change(harness.elements.fareInput, "1500");
    expect(harness.deps.requestStateSave).toHaveBeenCalledTimes(1);
  });
});
