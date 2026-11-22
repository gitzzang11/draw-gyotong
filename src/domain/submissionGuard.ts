/**
 * 저장을 기다리는 비동기 제출(확정)을 한 번만 실행한다. 확정 처리가 저장을 기다리는 동안에도 버튼은 그대로라
 * 연타하면 같은 작업이 여러 번 실행되고, 계획 노선처럼 "추가"하는 작업은 같은 대상이 여러 개 생긴다.
 */
export class SubmissionGuard {
  private submitting = false;

  get active() {
    return this.submitting;
  }

  async run<T>(action: () => Promise<T>): Promise<T | undefined> {
    if (this.submitting) return undefined;
    this.submitting = true;
    try {
      return await action();
    } finally {
      this.submitting = false;
    }
  }
}
