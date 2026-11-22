import { describe, expect, it } from "vitest";
import { resolveTransferStationName, transferStationNamesInOrder } from "../src/domain/transferNaming";

describe("resolveTransferStationName", () => {
  it("keeps a name the members already share", () => {
    expect(resolveTransferStationName(["시청", "중앙", "중앙"])).toBe("중앙");
  });

  it("uses the first listed name when every name differs", () => {
    expect(resolveTransferStationName(["서울역", "시청"])).toBe("서울역");
    expect(resolveTransferStationName(["시청", "서울역"])).toBe("시청");
  });

  it("ignores blank names and falls back to an empty name", () => {
    expect(resolveTransferStationName(["", "  ", "역삼"])).toBe("역삼");
    expect(resolveTransferStationName(["", " "])).toBe("");
  });
});

describe("transferStationNamesInOrder", () => {
  const members = [
    { id: "station-a", name: "시청" },
    { id: "station-b", name: "중앙" },
  ];

  it("orders names by the saved transfer membership", () => {
    expect(transferStationNamesInOrder(members, ["station-b", "station-a"])).toEqual(["중앙", "시청"]);
  });

  it("appends members the saved order does not list", () => {
    expect(transferStationNamesInOrder(members, ["station-b", "deleted-station"])).toEqual(["중앙", "시청"]);
  });
});
