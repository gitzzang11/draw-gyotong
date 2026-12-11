import { describe, expect, it } from "vitest";
import {
  autoServiceName,
  buildServiceDraftSummary,
  countStops,
  deriveServiceKind,
  lineTabOnOpen,
  renderCompareTable,
  renderServiceRow,
  renderStopStrip,
  renderStopVerticalList,
  type ServiceDraftInput,
} from "../src/ui/serviceManagement";

const stationIds = ["a", "b", "c", "d"];
const names = { a: "가", b: "나", c: "다", d: "라" };

function input(overrides: Partial<ServiceDraftInput> = {}): ServiceDraftInput {
  return {
    isNew: false,
    stationIds,
    stationNames: names,
    transferIds: new Set(["b"]),
    savedStopIds: ["a", "b", "c", "d"],
    draftStopIds: ["a", "b", "c", "d"],
    savedOperation: { trainSets: 4, roundTripMin: 50, headwayMin: 12.5 },
    draftOperation: { trainSets: 4, roundTripMin: 50, headwayMin: 12.5 },
    boardings: { a: 1000, b: 400, c: 300, d: 900 },
    otherServiceStops: [],
    ...overrides,
  };
}

describe("line panel tab on open", () => {
  it("returns to the last tab for the same route and opens a different route on 개요", () => {
    expect(lineTabOnOpen({ tab: "services", routeId: "r1" }, "r1")).toBe("services");
    expect(lineTabOnOpen({ tab: "services", routeId: "r1" }, "r2")).toBe("overview");
    expect(lineTabOnOpen({ tab: "settings", routeId: null }, "r1")).toBe("overview");
  });
});

describe("service kind and auto name", () => {
  it("is 완행 when every station is a stop and 급행 as soon as one is passed", () => {
    expect(deriveServiceKind(stationIds, ["a", "b", "c", "d"])).toBe("local");
    expect(deriveServiceKind(stationIds, ["a", "b", "d"])).toBe("express");
    expect(deriveServiceKind(["a", "d"], ["a", "d"])).toBe("local");
  });

  it("names a service after its destination and kind", () => {
    expect(autoServiceName("강변", "express")).toBe("강변행 급행");
    expect(autoServiceName("신설동", "local")).toBe("신설동행 완행");
  });

  it("counts stops and passes along the path", () => {
    expect(countStops(stationIds, ["a", "c", "d"])).toEqual({ stops: 3, passes: 1 });
  });
});

describe("stop pattern markup", () => {
  const stations = stationIds.map((id) => ({ id, name: names[id as keyof typeof names], transfer: id === "b" }));

  it("renders each station as a switch with its state and locks the terminals", () => {
    const html = renderStopStrip(stations, new Set(["a", "c", "d"]), new Set(["b"]), "#17733F");

    expect(html).toContain('aria-checked="false" data-stop-station="b" aria-label="나 통과"');
    expect(html).toContain('data-stop-station="a" aria-label="가 정차 · 기점·종점 필수" aria-disabled="true"');
    expect(html).toContain("is-changed");
    expect(html).toContain("--service-color:#17733F");
  });

  it("falls back to a neutral colour instead of injecting an unsafe one", () => {
    expect(renderStopStrip(stations, new Set(stationIds), new Set(), 'red;"onload=1')).not.toContain("onload");
  });

  it("lists daily boardings and the 정차/통과 state in the vertical pattern", () => {
    const html = renderStopVerticalList(stations, new Set(["a", "d"]), new Set(), { a: 38200, b: 12400 }, "#17733F");

    expect(html).toContain("38,200명");
    expect(html).toContain("<em>환승</em>");
    expect(html).toContain('game-vstop__state" aria-hidden="true">통과');
  });

  it("escapes station names", () => {
    const html = renderStopStrip([{ id: "x", name: "<b>역</b>", transfer: false }], new Set(["x"]), new Set(), "");
    expect(html).not.toContain("<b>역</b>");
  });
});

describe("service row", () => {
  const row = { id: "s1", name: "본선 완행", kind: "local" as const, color: "#17733F", selected: true, sets: 9, headwayMin: 4, stopFlags: [true, false, true], fromName: "시청", toName: "강변", roundTripMin: 62.4 };

  it("shows sets, headway, ends, stop and pass counts and the round trip", () => {
    const html = renderServiceRow(row);

    expect(html).toContain("<b>9편성</b> · 배차 4.0분");
    expect(html).toContain("시청 → 강변");
    expect(html).toContain("정차 2 · 통과 1");
    expect(html).toContain("왕복 62분");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("완행");
  });

  it("marks express services and says when no train is assigned", () => {
    const html = renderServiceRow({ ...row, kind: "express", sets: 0, headwayMin: 0, roundTripMin: 0 });

    expect(html).toContain("game-svc__kind is-express");
    expect(html).toContain("열차 없음");
    expect(html).toContain("왕복 -");
  });

  it("says the round trip of a service without trains is counted for one reference set", () => {
    const html = renderServiceRow({ ...row, sets: 0, headwayMin: 0, roundTripMin: 12.4 });

    expect(html).toContain("왕복 12분 (1편성 기준)");
    expect(renderServiceRow(row)).not.toContain("1편성 기준");
  });
});

describe("draft summary", () => {
  it("shows the same sets' round trip and headway before and after, worse when a stop is added", () => {
    const summary = buildServiceDraftSummary(input({
      savedStopIds: ["a", "d"],
      draftStopIds: ["a", "b", "d"],
      draftOperation: { trainSets: 4, roundTripMin: 52.4, headwayMin: 13 },
      savedOperation: { trainSets: 4, roundTripMin: 50, headwayMin: 12.5 },
    }));

    expect(summary.timing).toEqual([
      { label: "왕복 시간", from: "50분", to: "52분", tone: "bad" },
      { label: "같은 4편성의 배차", from: "12.5분", to: "13.0분", tone: "bad" },
    ]);
    expect(summary.kind).toBe("express");
    expect(summary.changedIds).toEqual(["b"]);
  });

  it("reports passed stations' daily boardings and names the stations whose service changed", () => {
    const summary = buildServiceDraftSummary(input({
      savedStopIds: ["a", "d"],
      draftStopIds: ["a", "b", "d"],
      otherServiceStops: [["a", "b", "c", "d"]],
    }));

    expect(summary.reach[0]).toEqual({ label: "통과역 하루 승하차", from: "700명", to: "300명", tone: "good" });
    expect(summary.reach[1]).toEqual({ label: "나 정차 계통", from: "1개", to: "2개", tone: "" });
  });

  it("warns when a passed transfer station or a station nobody serves is created", () => {
    const summary = buildServiceDraftSummary(input({ savedStopIds: ["a", "b", "c", "d"], draftStopIds: ["a", "d"], otherServiceStops: [["a", "d"]] }));

    expect(summary.hints).toContain("나은(는) 환승역입니다. 이 계통으로는 갈아탈 수 없습니다.");
    expect(summary.hints).toContain("나에는 서는 계통이 없습니다.");
    expect(summary.reach.find((row) => row.label === "나 정차 계통")).toEqual({ label: "나 정차 계통", from: "1개", to: "없음", tone: "bad" });
  });

  it("gives a new service one expected column and flags a round trip counted for one reference set", () => {
    const summary = buildServiceDraftSummary(input({
      isNew: true,
      savedStopIds: undefined,
      savedOperation: undefined,
      draftStopIds: ["a", "d"],
      draftOperation: { trainSets: 0, roundTripMin: 46.2, headwayMin: 0 },
    }));

    expect(summary.timing).toEqual([{ label: "왕복 시간 (1편성 기준)", to: "46분", tone: "" }]);
    expect(summary.line).toBe("왕복 약 46분 · 정차 2 · 통과 2");
    expect(renderCompareTable(summary.timing, "x")).not.toContain("지금");
  });

  it("renders a before/after table with both columns for an existing service", () => {
    const html = renderCompareTable([{ label: "왕복 시간", from: "50분", to: "52분", tone: "bad" }], "운행 시간 비교");

    expect(html).toContain("지금");
    expect(html).toContain("바꾼 뒤");
    expect(html).toContain('game-svc-cmp__to is-bad">52분');
  });
});
