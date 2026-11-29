/**
 * 재정 관리 대화상자: 열고 닫기, 현황·예상 효과 표시, 운임 입력, 대출·상환 확인 흐름, 통계 화면 이동.
 *
 * 대화상자는 주입받은 관리자로만 열고 닫는다. 대출·상환 버튼은 열 때마다 같은 키로 연결하므로
 * 다시 열어도 리스너가 쌓이지 않는다. 게임 상태와 계산은 주입받은 콜백이 맡는다(이 모듈은 게임 상태를 모른다).
 * `main.ts`의 updateEconomyHud가 매 갱신마다 renderReadouts를 다시 부르는 흐름은 부르는 쪽이 연결한다.
 */
import type { EconomyState, StatisticsState } from "../domain/financeStateTypes.ts";
import type { OperatingForecast } from "../operatingForecast.ts";
import type { DialogManager } from "./dialogManager.ts";

/** 재정 대화상자가 그리는 예상 효과(운영 예측 + 철도 이용 전환율). */
export type FinanceForecast = OperatingForecast & {
  captureRate: number;
};

export type FinanceDialogElements = {
  dialog: HTMLElement | null;
  cashReadout: HTMLElement | null;
  dailyNetReadout: HTMLElement | null;
  loanReadout: HTMLElement | null;
  demandReadout: HTMLElement | null;
  loanNote: HTMLElement | null;
  forecastContent: HTMLElement | null;
  fareInput: HTMLInputElement | null;
  autoFareButton: HTMLButtonElement | null;
  loanButton: HTMLButtonElement | null;
  repayButton: HTMLButtonElement | null;
  statisticsButton: HTMLElement | null;
  /** 재정 대화상자에 파산 경고 표시가 있을 때만 채운다. 없으면 파산 상태는 HUD가 알린다. */
  bankruptcyWarning: HTMLElement | null;
};

export type FinanceDialogDependencies = {
  getEconomy: () => EconomyState;
  setEconomy: (economy: EconomyState) => void;
  getStatistics: () => StatisticsState;
  getGameMode: () => "career" | "sandbox";
  loanPrincipal: number;
  currentLoanInterestRate: () => number;
  currentLoanMonthlyPayment: () => number;
  nextRepaymentAmount: () => number;
  takeLoan: () => void;
  repayLoan: () => void;
  calculateAutoFare: () => number;
  calculateDemandResponsiveForecast: () => FinanceForecast;
  renderOperatingForecastComparison: (forecast: FinanceForecast) => string;
  formatCost: (cost: number) => string;
  formatSignedCost: (cost: number) => string;
  /** 보유 자금 표시. 자금 제한이 없는 모드에서는 금액 대신 무한 기호를 쓴다. */
  formatCash: (cash: number) => string;
  updateEconomyHud: () => void;
  requestStateSave: () => void;
  openDecisionDialog: (
    message: string,
    warning: string,
    confirmLabel: string,
    action: () => void,
    intent: "danger" | "build",
    title?: string,
  ) => void;
  openStatisticsScreen: () => void;
  playFeedback: (kind: "select") => void;
  isBankrupt: () => boolean;
  dialogManager: Pick<DialogManager, "open" | "close" | "bind">;
};

const sandboxLoanNote = "샌드박스에서는 대출이 필요하지 않습니다.";
const bankruptcyWarningText = "자금이 파산 한도 미만입니다.";

/** 운임 입력과 같은 규칙(정수, 범위 제한)으로 맞춘다. */
function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function setText(element: HTMLElement | null, text: string) {
  if (element) element.textContent = text;
}

/** 글자를 입력 중인 칸은 사용자의 커서를 지키려고 건드리지 않는다. */
function isActiveElement(element: HTMLElement) {
  return typeof document !== "undefined" && document.activeElement === element;
}

export class FinanceDialogController {
  private installed = false;

  constructor(
    private readonly elements: FinanceDialogElements,
    private readonly deps: FinanceDialogDependencies,
  ) {}

  /** 운임 입력·자동 운임·통계 버튼을 한 번만 연결한다. */
  install() {
    if (this.installed) return;
    this.installed = true;
    const { fareInput, autoFareButton, statisticsButton } = this.elements;

    fareInput?.addEventListener("change", () => {
      const value = parseInt(fareInput.value, 10);
      if (Number.isNaN(value)) return;
      const economy = this.deps.getEconomy();
      this.deps.setEconomy({ ...economy, fare: clampInteger(value, 900, 4200), autoFare: false });
      this.deps.requestStateSave();
      this.renderReadouts();
      this.deps.updateEconomyHud();
    });

    autoFareButton?.addEventListener("click", () => {
      const economy = this.deps.getEconomy();
      const autoFare = !economy.autoFare;
      const fare = autoFare ? this.deps.calculateAutoFare() : economy.fare;
      this.deps.setEconomy({ ...economy, autoFare, fare });
      this.deps.requestStateSave();
      this.renderReadouts();
      this.deps.updateEconomyHud();
    });

    statisticsButton?.addEventListener("click", () => {
      this.close();
      this.deps.openStatisticsScreen();
    });
  }

  open() {
    const { dialog, loanButton, repayButton } = this.elements;
    if (!dialog) return;
    this.deps.dialogManager.open("finance");
    if (loanButton) {
      this.deps.dialogManager.bind("finance", "loan", loanButton, "click", () => {
        this.openLoanDecision(() => {
          this.deps.updateEconomyHud();
          this.open();
        });
      });
    }
    if (repayButton) {
      this.deps.dialogManager.bind("finance", "repay", repayButton, "click", () => this.openRepaymentDecision());
    }
    this.deps.updateEconomyHud();
    this.renderReadouts();
    this.renderForecast();
    this.deps.playFeedback("select");
  }

  close() {
    this.deps.dialogManager.close("finance");
  }

  /** 현황 값·대출 안내·운임 입력·버튼 상태를 현재 상태에 맞춘다. */
  renderReadouts() {
    const {
      cashReadout, dailyNetReadout, loanReadout, demandReadout, loanNote,
      fareInput, autoFareButton, loanButton, repayButton, bankruptcyWarning,
    } = this.elements;
    const economy = this.deps.getEconomy();
    const latestRecord = this.deps.getStatistics().dailyRecords.at(-1);
    const dailyNet = latestRecord ? latestRecord.revenue - latestRecord.expenses : economy.revenue - economy.maintenance;
    setText(cashReadout, this.deps.formatCash(economy.cash));
    setText(dailyNetReadout, this.deps.formatSignedCost(dailyNet));
    dailyNetReadout?.classList.toggle("negative", dailyNet < 0);
    dailyNetReadout?.classList.toggle("positive", dailyNet >= 0);
    setText(loanReadout, this.deps.formatSignedCost(economy.loanBalance));
    setText(demandReadout, `${economy.demand.toLocaleString("ko-KR")} 명`);
    const sandbox = this.deps.getGameMode() === "sandbox";
    const repayment = this.deps.nextRepaymentAmount();
    if (loanButton) loanButton.disabled = sandbox;
    if (repayButton) repayButton.disabled = repayment <= 0;
    setText(loanNote, sandbox
      ? sandboxLoanNote
      : `대출 1건 ${this.deps.formatCost(this.deps.loanPrincipal)} · 연 이자 ${(this.deps.currentLoanInterestRate() * 100).toFixed(1)}%. ${repayment > 0 ? `다음 상환 ${this.deps.formatCost(repayment)}.` : "상환할 대출이 없습니다."} 실행 전에 금액과 실행 후 잔액을 확인합니다.`);
    if (fareInput && !isActiveElement(fareInput)) fareInput.value = String(economy.fare);
    autoFareButton?.classList.toggle("active", economy.autoFare);
    autoFareButton?.setAttribute("aria-pressed", String(economy.autoFare));
    if (autoFareButton) autoFareButton.textContent = economy.autoFare ? "자동 운임 적용 중" : "수동 운임 변경";
    if (bankruptcyWarning) {
      const bankrupt = this.deps.isBankrupt();
      bankruptcyWarning.hidden = !bankrupt;
      bankruptcyWarning.textContent = bankrupt ? bankruptcyWarningText : "";
    }
  }

  /** 대출 확인 창을 연다. 확인하면 takeLoan 뒤 afterLoan을 부른다(계획 자금 조달도 같은 흐름을 쓴다). */
  openLoanDecision(afterLoan: () => void) {
    const { cash, loanBalance } = this.deps.getEconomy();
    const principal = this.deps.loanPrincipal;
    this.deps.openDecisionDialog(
      `${this.deps.formatCost(principal)}을 대출할까요?`,
      `자금 ${this.deps.formatSignedCost(cash)} → ${this.deps.formatSignedCost(cash + principal)} · 대출 잔액 ${this.deps.formatCost(loanBalance)} → ${this.deps.formatCost(loanBalance + principal)} · 연 이자 ${(this.deps.currentLoanInterestRate() * 100).toFixed(1)}% · 월 상환 ${this.deps.formatCost(this.deps.currentLoanMonthlyPayment())}(20년)`,
      `${this.deps.formatCost(principal)} 대출`,
      () => {
        this.deps.takeLoan();
        afterLoan();
      },
      "build",
      "대출 확인",
    );
  }

  private openRepaymentDecision() {
    const payment = this.deps.nextRepaymentAmount();
    if (payment <= 0) return;
    const { cash, loanBalance } = this.deps.getEconomy();
    this.deps.openDecisionDialog(
      `대출 ${this.deps.formatCost(payment)}을 상환할까요?`,
      `자금 ${this.deps.formatSignedCost(cash)} → ${this.deps.formatSignedCost(cash - payment)} · 대출 잔액 ${this.deps.formatCost(loanBalance)} → ${this.deps.formatCost(Math.max(0, loanBalance - payment))}`,
      `${this.deps.formatCost(payment)} 상환`,
      () => {
        this.deps.repayLoan();
        this.deps.updateEconomyHud();
        this.open();
      },
      "build",
      "상환 확인",
    );
  }

  private renderForecast() {
    const { forecastContent } = this.elements;
    if (!forecastContent) return;
    forecastContent.innerHTML = this.deps.renderOperatingForecastComparison(this.deps.calculateDemandResponsiveForecast());
  }
}
