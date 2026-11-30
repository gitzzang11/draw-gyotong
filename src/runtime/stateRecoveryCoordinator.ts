import type { UpdateDomain, UpdateReason } from "../updateScheduler.ts";

type RecoveryScope = "partial" | "full";

interface RecoveryPlan {
  scope: RecoveryScope;
  domains: UpdateDomain[];
  rebuildRouter: boolean;
}

interface StateRecoveryContext<T> {
  capture(): T;
  /** 끝날 때까지 동기로 상태를 되돌려야 한다. 검증·화면 갱신은 이 호출이 끝난 뒤에 돈다. */
  restore(snapshot: T): unknown;
  requestUpdates(domains: UpdateDomain[], reason: UpdateReason): void;
  fullReconcile(): void;
  rebuildRouter(): void;
  validate(): void;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as PromiseLike<unknown> | null)?.then === "function";
}

export class StateRecoveryCoordinator<T> {
  private recoveryInProgress = false;

  constructor(private readonly context: StateRecoveryContext<T>) {}

  snapshot(): T {
    return this.context.capture();
  }

  recover(snapshot: T, plan: RecoveryPlan): boolean {
    if (this.recoveryInProgress) return false;
    this.recoveryInProgress = true;
    try {
      if (isPromiseLike(this.context.restore(snapshot))) {
        throw new Error("상태 복원이 동기로 끝나지 않았습니다. 검증과 화면 갱신이 복원 전에 돌게 됩니다.");
      }
      this.context.validate();
      if (plan.rebuildRouter) this.context.rebuildRouter();
      if (plan.scope === "full") this.context.fullReconcile();
      else this.context.requestUpdates(plan.domains, "network-structure");
      return true;
    } finally {
      this.recoveryInProgress = false;
    }
  }
}
