import { describe, expect, it } from "vitest";
import { PriorityQueue } from "../src/priorityQueue.ts";

function pseudoRandom(seed: { value: number }) {
  seed.value = (seed.value * 1664525 + 1013904223) % 4294967296;
  return seed.value / 4294967296;
}

describe("priority queue", () => {
  it("pops the smallest priority first", () => {
    const queue = new PriorityQueue<string>();
    queue.push("late", 30);
    queue.push("soon", 1);
    queue.push("middle", 12);
    expect([queue.pop(), queue.pop(), queue.pop(), queue.pop()]).toEqual(["soon", "middle", "late", undefined]);
    expect(queue.size).toBe(0);
  });

  it("pops equal priorities in insertion order", () => {
    const queue = new PriorityQueue<string>();
    for (const item of ["a", "b", "c", "d", "e"]) queue.push(item, 5);
    expect(Array.from({ length: 5 }, () => queue.pop())).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("matches a stable sort of the same entries", () => {
    const seed = { value: 20240607 };
    const entries = Array.from({ length: 400 }, (_, index) => ({
      item: `entry-${index}`,
      priority: Math.floor(pseudoRandom(seed) * 40) / 4,
    }));
    const queue = new PriorityQueue<string>();
    for (const entry of entries) queue.push(entry.item, entry.priority);
    const actual = entries.map(() => queue.pop());
    const expected = [...entries].sort((left, right) => left.priority - right.priority).map((entry) => entry.item);
    expect(actual).toEqual(expected);
  });

  it("keeps stable order while entries are pushed and popped alternately", () => {
    const queue = new PriorityQueue<string>();
    queue.push("first", 2);
    queue.push("second", 2);
    expect(queue.pop()).toBe("first");
    queue.push("third", 2);
    queue.push("urgent", 0);
    expect(queue.pop()).toBe("urgent");
    expect(queue.pop()).toBe("second");
    queue.push("fourth", 2);
    queue.push("fifth", 2);
    expect([queue.pop(), queue.pop(), queue.pop()]).toEqual(["third", "fourth", "fifth"]);
  });

  it("supports repeated priorities for one logical entry without losing order", () => {
    const queue = new PriorityQueue<{ node: string; distance: number }>();
    queue.push({ node: "b", distance: 4 }, 4);
    queue.push({ node: "a", distance: 1 }, 1);
    queue.push({ node: "b", distance: 2 }, 2);
    queue.push({ node: "a", distance: 3 }, 3);
    expect(Array.from({ length: 4 }, () => queue.pop()?.node)).toEqual(["a", "b", "a", "b"]);
  });
});
