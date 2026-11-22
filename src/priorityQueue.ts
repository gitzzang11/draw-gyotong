/**
 * Binary min-heap. Entries with an equal priority leave in insertion order, so the
 * queue reproduces the stable ordering an array frontier got from sorting before
 * every step, without the O(n log n) re-sort or the O(n) shift.
 */
export class PriorityQueue<T> {
  private readonly items: T[] = [];
  private readonly priorities: number[] = [];
  private readonly orders: number[] = [];
  private nextOrder = 0;

  get size(): number {
    return this.items.length;
  }

  push(item: T, priority: number): void {
    this.items.push(item);
    this.priorities.push(priority);
    this.orders.push(this.nextOrder);
    this.nextOrder += 1;
    this.siftUp(this.items.length - 1);
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const lastIndex = this.items.length - 1;
    this.assign(0, lastIndex);
    this.items.pop();
    this.priorities.pop();
    this.orders.pop();
    if (this.items.length > 0) this.siftDown(0);
    return top;
  }

  private assign(target: number, source: number): void {
    this.items[target] = this.items[source];
    this.priorities[target] = this.priorities[source];
    this.orders[target] = this.orders[source];
  }

  private precedes(left: number, right: number): boolean {
    if (this.priorities[left] !== this.priorities[right]) return this.priorities[left] < this.priorities[right];
    return this.orders[left] < this.orders[right];
  }

  private siftUp(index: number): void {
    let child = index;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (!this.precedes(child, parent)) return;
      this.swap(child, parent);
      child = parent;
    }
  }

  private siftDown(index: number): void {
    let parent = index;
    const last = this.items.length - 1;
    while (true) {
      const left = parent * 2 + 1;
      if (left > last) return;
      const right = left + 1;
      const next = right <= last && this.precedes(right, left) ? right : left;
      if (!this.precedes(next, parent)) return;
      this.swap(parent, next);
      parent = next;
    }
  }

  private swap(left: number, right: number): void {
    const item = this.items[left];
    const priority = this.priorities[left];
    const order = this.orders[left];
    this.items[left] = this.items[right];
    this.priorities[left] = this.priorities[right];
    this.orders[left] = this.orders[right];
    this.items[right] = item;
    this.priorities[right] = priority;
    this.orders[right] = order;
  }
}
