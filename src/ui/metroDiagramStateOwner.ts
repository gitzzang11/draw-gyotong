export type DiagramPoint = {
  x: number;
  y: number;
};

/** 역 이름을 놓는 8방향. 없으면 자동(겹치지 않는 자리)이다. */
export type DiagramLabelSide = "e" | "w" | "n" | "s" | "ne" | "nw" | "se" | "sw";

export type MetroDiagramState = {
  autoPositions: Record<string, DiagramPoint>;
  manualPositions: Record<string, DiagramPoint>;
  /** 역마다 플레이어가 고른 이름 위치. 저장에 남기며, 옛 세이브에는 없는 필드다. */
  labelSides: Record<string, DiagramLabelSide>;
  /** "theme"은 앱 지도 테마(종이/먹)를 따른다. 나머지는 플레이어가 고른 고정 배경. */
  background: "theme" | "dark" | "light" | "blueprint";
  showStationNames: boolean;
  showCompanyInfo: boolean;
  selectedRouteId: string;
  layoutVersion: number;
  networkSignature: string;
};

const defaultDiagramState: MetroDiagramState = {
  autoPositions: {},
  manualPositions: {},
  labelSides: {},
  background: "theme",
  showStationNames: true,
  showCompanyInfo: true,
  selectedRouteId: "all",
  // 4: 새 노선도 배치(src/diagram). 손으로 옮긴 위치를 화면 좌표가 아니라 칸 단위로 저장한다.
  layoutVersion: 4,
  networkSignature: "",
};

export function normalizeMetroDiagramState(state?: MetroDiagramState): MetroDiagramState {
  const version = state?.layoutVersion ?? 0;
  // 3 미만: 공개 지도 배치 시절이라 배경도 기본값으로. 4 미만: 위치 좌표계가 달라 손으로 옮긴 위치·자동 위치를 버린다.
  const usingPublicMapLayout = version < 3;
  const usingOldPositions = version < defaultDiagramState.layoutVersion;
  const background: MetroDiagramState["background"] = usingPublicMapLayout
    ? defaultDiagramState.background
    : state?.background === "dark" || state?.background === "blueprint" || state?.background === "light"
      ? state.background
      : defaultDiagramState.background;
  return {
    ...defaultDiagramState,
    ...(state ?? {}),
    background,
    layoutVersion: defaultDiagramState.layoutVersion,
    autoPositions: usingOldPositions ? {} : state?.autoPositions ?? {},
    manualPositions: usingOldPositions ? {} : state?.manualPositions ?? {},
    // 이름 위치는 배치 버전과 무관한 새 필드라, 옛 세이브에서는 비어 있는 채로 읽는다.
    labelSides: state?.labelSides ?? {},
  };
}

export class MetroDiagramStateOwner {
  private currentValue: MetroDiagramState;

  constructor(initialState?: MetroDiagramState) {
    this.currentValue = normalizeMetroDiagramState(initialState);
  }

  get current() {
    return this.currentValue;
  }

  replace(state?: MetroDiagramState) {
    this.currentValue = normalizeMetroDiagramState(state);
    return this.currentValue;
  }

  reset() {
    return this.replace();
  }

  selectRoute(selectedRouteId: string) {
    return this.patch({ selectedRouteId });
  }

  setBackground(background: MetroDiagramState["background"]) {
    return this.patch({ background });
  }

  setStationNamesVisible(showStationNames: boolean) {
    return this.patch({ showStationNames });
  }

  setCompanyInfoVisible(showCompanyInfo: boolean) {
    return this.patch({ showCompanyInfo });
  }

  setManualPosition(stationId: string, position: DiagramPoint) {
    return this.patch({ manualPositions: { ...this.currentValue.manualPositions, [stationId]: position } });
  }

  mergeManualPositions(positions: Record<string, DiagramPoint>) {
    return this.patch({ manualPositions: { ...this.currentValue.manualPositions, ...positions } });
  }

  setLabelSide(stationId: string, side: DiagramLabelSide | null) {
    const labelSides = { ...this.currentValue.labelSides };
    if (side) labelSides[stationId] = side;
    else delete labelSides[stationId];
    return this.patch({ labelSides });
  }

  replaceLabelSides(labelSides: Record<string, DiagramLabelSide>) {
    return this.patch({ labelSides: { ...labelSides } });
  }

  updateLayout(
    autoPositions: Record<string, DiagramPoint>,
    manualPositions: Record<string, DiagramPoint>,
    networkSignature: string,
  ) {
    return this.patch({ autoPositions, manualPositions, networkSignature });
  }

  removeNodes(nodeIds: ReadonlySet<string>) {
    return this.patch({
      autoPositions: Object.fromEntries(
        Object.entries(this.currentValue.autoPositions).filter(([id]) => !nodeIds.has(id)),
      ),
      manualPositions: Object.fromEntries(
        Object.entries(this.currentValue.manualPositions).filter(([id]) => !nodeIds.has(id)),
      ),
      labelSides: Object.fromEntries(
        Object.entries(this.currentValue.labelSides).filter(([id]) => !nodeIds.has(id)),
      ) as Record<string, DiagramLabelSide>,
      networkSignature: "",
    });
  }

  /** 지금 노선도에 없는 역의 수동 편집 흔적만 지운다(자동 배치 기준과 서명은 유지한다). */
  pruneEditEntries(knownNodeIds: ReadonlySet<string>) {
    const manualPositions = Object.fromEntries(
      Object.entries(this.currentValue.manualPositions).filter(([id]) => knownNodeIds.has(id)),
    );
    const labelSides = Object.fromEntries(
      Object.entries(this.currentValue.labelSides).filter(([id]) => knownNodeIds.has(id)),
    ) as Record<string, DiagramLabelSide>;
    if (
      Object.keys(manualPositions).length === Object.keys(this.currentValue.manualPositions).length
      && Object.keys(labelSides).length === Object.keys(this.currentValue.labelSides).length
    ) return this.currentValue;
    return this.patch({ manualPositions, labelSides });
  }

  invalidateNetwork() {
    return this.patch({ networkSignature: "" });
  }

  resetLayout() {
    return this.patch({ autoPositions: {}, manualPositions: {}, networkSignature: "" });
  }

  private patch(patch: Partial<MetroDiagramState>) {
    this.currentValue = { ...this.currentValue, ...patch };
    return this.currentValue;
  }
}
