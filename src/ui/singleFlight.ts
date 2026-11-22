/**
 * 동시에 들어온 같은 요청을 하나로 합친다(단일 실행).
 *
 * 첫 호출이 일을 시작하면, 끝나기 전에 들어온 호출은 새로 시작하지 않고 같은 약속을 받는다.
 * 그래서 두 번 눌러도 화면이 두 번 열리거나 두 번 만들어지지 않는다. 끝난 뒤의 호출은 새로 실행한다.
 */
export class SingleFlight<T> {
  private pending: Promise<T> | null = null;

  get running() {
    return this.pending !== null;
  }

  run(task: () => Promise<T>): Promise<T> {
    if (this.pending) return this.pending;
    this.pending = task().then(
      (value) => {
        this.pending = null;
        return value;
      },
      (error: unknown) => {
        this.pending = null;
        throw error;
      },
    );
    return this.pending;
  }
}
