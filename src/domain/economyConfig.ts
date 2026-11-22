/*
 * 건설 비용 상수. 금액은 게임 내부 화폐, 거리는 km 기준이며 기존 리터럴과 같은 의미다.
 * 도시·난이도 배율과 국비 보조, 진행 속도 배율은 이 값에 곱해 적용한다.
 */
/** 노선 1km당 기본 건설비 */
export const baseCostPerKm = 1200;
/** 교량 1회 통과 건설비 */
export const bridgeCostPerCrossing = 4200;
/** 터널 1회 통과 건설비 */
export const tunnelCostPerCrossing = 6800;
/** 산악 구간 1km당 추가 건설비 */
export const mountainCostPerKm = 950;
/** 계획 역 1개 건설비 */
export const stationConstructionCost = 180;
/** 계획 환승 1개 건설비 */
export const transferConstructionCost = 40;
