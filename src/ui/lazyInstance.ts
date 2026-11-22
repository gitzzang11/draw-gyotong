/**
 * 처음 필요할 때 한 번만 만들어 쓰는 인스턴스(지연 로딩 화면용).
 *
 * `ensure()`는 여러 번 동시에 불려도 만들어 보는 것은 한 번뿐이고, 만든 뒤에는 그대로 돌려준다.
 * 만드는 데 실패하면 오류를 한 번 알리고 null을 돌려준다. 이때 캐시를 비워 두어 다음 호출에서 다시
 * 시도할 수 있다(네트워크가 잠시 끊긴 경우 화면을 열 때마다 다시 시도할 수 있게).
 */
export class LazyInstance<T> {
  private instance: T | null = null;
  private pending: Promise<T | null> | null = null;

  constructor(
    private readonly create: () => Promise<T>,
    private readonly onError: (error: unknown) => void,
  ) {}

  /** 이미 만들어졌으면 그 인스턴스, 아니면 null(불러오기를 시작하지 않는다). */
  get current(): T | null {
    return this.instance;
  }

  get loaded() {
    return this.instance !== null;
  }

  async ensure(): Promise<T | null> {
    if (this.instance) return this.instance;
    if (!this.pending) {
      this.pending = this.create()
        .then((created) => {
          this.instance = created;
          return created;
        })
        .catch((error: unknown) => {
          this.onError(error);
          return null;
        })
        .finally(() => {
          this.pending = null;
        });
    }
    return this.pending;
  }
}
