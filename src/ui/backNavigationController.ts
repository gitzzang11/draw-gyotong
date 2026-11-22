/**
 * 시스템 뒤로가기(안드로이드 하드웨어 back·브라우저 back) 한 번에 한 단계만 닫는 우선순위 스택.
 *
 * docs/design/MOBILE_UX.md §9의 닫기 순서를 타입이 붙은 단계 목록으로 소유한다. 어떤 표면이 열렸는지와
 * 그 표면을 닫는 방법(닫기 버튼 클릭 등)은 주입받은 단계가 맡고, 이 모듈은 게임·DOM 상태를 모른다.
 * 닫을 것이 없으면 "한 번 더 누르면 종료" 안내를 띄우고, 2초 안에 다시 누르면 저장을 요청한 뒤 false(앱 종료)를 돌려준다.
 */

/** MOBILE_UX §9의 닫기 우선순위. 앞에 있을수록 먼저 닫는다. */
export type BackNavigationStepId =
  | "menu-rail-modes"
  | "menu-modify-tools"
  | "menu-layers"
  | "modal"
  | "workspace"
  | "draft-map-edit"
  | "draft-review"
  | "tool"
  | "expanded-inspector"
  | "inspector";

/**
 * 실제 닫기 순서(§9 1~8, 2026-10 기준 구현과 같은 순서).
 * 1·열린 메뉴(모드 목록·더보기·레이어) → 2·맨 위 대화상자 → 7·전체 화면 → 3·정차역 지도 편집·작도 검토
 * → 4·켜진 도구를 탐색으로 → 5·펼친 정보창 접기 → 6·정보창 닫기. 전체 화면을 먼저 닫는 것은
 * 화면을 덮은 표면을 먼저 치우기 위해서다(§9 구현 항목과 같다).
 */
export const BACK_NAVIGATION_ORDER: readonly BackNavigationStepId[] = [
  "menu-rail-modes",
  "menu-modify-tools",
  "menu-layers",
  "modal",
  "workspace",
  "draft-map-edit",
  "draft-review",
  "tool",
  "expanded-inspector",
  "inspector",
];

/** 뒤로가기로 닫을 수 있는 표면 하나. */
export type BackNavigationStep = {
  id: BackNavigationStepId;
  /** 지금 이 표면이 열려 있는지 */
  isOpen: () => boolean;
  /** 한 단계 닫는다. */
  close: () => void;
};

/** 시작 화면은 위 단계보다 먼저 닫는다. 안내판이 없으면 바로 종료 의도를 묻는다(§9). */
export type BackNavigationTitleScreen = {
  isOpen: () => boolean;
  hasOpenSheet: () => boolean;
  closeSheet: () => void;
};

export const BACK_EXIT_PROMPT_MESSAGE = "뒤로 버튼을 한 번 더 누르면 게임을 종료합니다.";
export const BACK_EXIT_PROMPT_WINDOW_MS = 2000;

export type BackNavigationDependencies = {
  /** 열려 있을 수 있는 표면들. 순서는 BACK_NAVIGATION_ORDER로 정해진다. */
  steps: readonly BackNavigationStep[];
  titleScreen: BackNavigationTitleScreen;
  hasActiveGameSession: () => boolean;
  saveBeforeExit: () => void | Promise<unknown>;
  showToast: (message: string) => void;
  now?: () => number;
  exitPromptWindowMs?: number;
};

/** 주입 순서와 상관없이 §9 순서로 정렬한다(같은 단계가 둘이면 준 순서를 지킨다). */
export function orderBackNavigationSteps(steps: readonly BackNavigationStep[]): BackNavigationStep[] {
  return [...steps].sort(
    (left, right) => BACK_NAVIGATION_ORDER.indexOf(left.id) - BACK_NAVIGATION_ORDER.indexOf(right.id),
  );
}

export class BackNavigationController {
  private readonly steps: BackNavigationStep[];
  private readonly now: () => number;
  private readonly exitPromptWindowMs: number;
  private lastExitPromptAt = 0;

  constructor(private readonly deps: BackNavigationDependencies) {
    this.steps = orderBackNavigationSteps(deps.steps);
    this.now = deps.now ?? (() => performance.now());
    this.exitPromptWindowMs = deps.exitPromptWindowMs ?? BACK_EXIT_PROMPT_WINDOW_MS;
  }

  /** 닫기 우선순위(높은 것부터). 테스트·점검용. */
  stepIds(): BackNavigationStepId[] {
    return this.steps.map((step) => step.id);
  }

  /** true면 무언가를 닫았고, false면 앱을 닫아도 된다(2초 안에 두 번 눌렀을 때). */
  handleSystemBack(): boolean {
    if (this.deps.titleScreen.isOpen()) {
      if (this.deps.titleScreen.hasOpenSheet()) {
        this.deps.titleScreen.closeSheet();
        return true;
      }
      return this.confirmExit();
    }
    const step = this.steps.find((candidate) => candidate.isOpen());
    if (!step) return this.confirmExit();
    step.close();
    return true;
  }

  /** 한 번 더 누르면 종료 안내를 띄우고, 2초 안에 다시 부르면 저장 후 false를 돌려준다. */
  confirmExit(): boolean {
    const now = this.now();
    if (now - this.lastExitPromptAt < this.exitPromptWindowMs) {
      if (this.deps.hasActiveGameSession()) void this.deps.saveBeforeExit();
      return false;
    }
    this.lastExitPromptAt = now;
    this.deps.showToast(BACK_EXIT_PROMPT_MESSAGE);
    return true;
  }

  /** MainActivity가 먼저 부르는 window.__drawGyotongBack 계약을 등록한다. */
  install(target: { __drawGyotongBack?: () => boolean }) {
    target.__drawGyotongBack = () => this.handleSystemBack();
  }
}
