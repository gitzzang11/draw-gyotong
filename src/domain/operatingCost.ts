/**
 * 노선·역 하루 유지비(억). 운영 중인 노선 1km당 0.012억(연 약 4.4억), 운영 중인 역 1곳당 0.01억(연 약 3.7억).
 * 예전에는 0이라 노선을 길게 깔수록 손해가 없었다(2026-10-11).
 */
export const lineMaintenancePerKmDay = 0.012;
export const stationMaintenancePerDay = 0.01;
/** 일 수요 중 첨두 한 시간 혼잡 방향 비율(일 수요 10.5% × 방향 58%). 노선 혼잡·편성 수 계산에 쓴다. */
export const peakDirectionalDemandShare = 0.105 * 0.58;
