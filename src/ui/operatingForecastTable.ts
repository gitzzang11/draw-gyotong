/**
 * 운영 설정 예상 효과 표(전일 확정 vs 현재 예상).
 * 편성 관리 패널과 재정 대화상자가 같은 표를 쓰므로 한곳에 둔다.
 */
import type { DailyStatisticsRecord } from "../domain/financeStateTypes.ts";
import type { DemandResponsiveForecast } from "../operatingForecast.ts";
import { formatCost, formatSignedCost } from "./displayFormatters.ts";

export type OperatingComparisonMetric = "demand" | "captureRate" | "crowding" | "waitMin" | "satisfaction" | "revenue" | "netProfit";

export const operatingComparisonMetrics: readonly OperatingComparisonMetric[] = [
  "demand",
  "captureRate",
  "crowding",
  "waitMin",
  "satisfaction",
  "revenue",
  "netProfit",
];

const metricLabels: Record<OperatingComparisonMetric, string> = {
  demand: "실제 이용객",
  captureRate: "철도 이용 전환율",
  crowding: "혼잡도",
  waitMin: "대기시간",
  satisfaction: "만족도",
  revenue: "운임 수익",
  netProfit: "순이익",
};

export function operatingMetricText(metric: OperatingComparisonMetric, value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return "-";
  if (metric === "demand") return `${Math.round(value).toLocaleString("ko-KR")}명`;
  if (metric === "captureRate") return `${Math.round(value * 100)}%`;
  if (metric === "crowding") return `${Math.round(value * 100)}%`;
  if (metric === "waitMin") return `${value.toFixed(1)}분`;
  if (metric === "satisfaction") return `${Math.round(value)}점`;
  if (metric === "revenue") return formatCost(value);
  return formatSignedCost(value);
}

export function renderOperatingForecastTable(forecast: DemandResponsiveForecast, confirmed: DailyStatisticsRecord | undefined) {
  const confirmedValues: Record<OperatingComparisonMetric, number | undefined> = {
    demand: confirmed?.passengers,
    captureRate: confirmed?.captureRate,
    crowding: confirmed?.crowding,
    waitMin: confirmed?.waitMin,
    satisfaction: confirmed?.satisfaction,
    revenue: confirmed?.revenue,
    netProfit: confirmed ? confirmed.revenue - confirmed.expenses : undefined,
  };
  const forecastValues: Record<OperatingComparisonMetric, number | undefined> = {
    demand: forecast.demand,
    captureRate: forecast.captureRate,
    crowding: forecast.crowding,
    waitMin: forecast.waitMin,
    satisfaction: forecast.satisfaction,
    revenue: forecast.revenue,
    netProfit: forecast.netProfit,
  };
  return `<section class="dg-panel__section" aria-label="운영 설정 예상 효과">
    <h3 class="dg-panel__section-label">운영 예상 효과</h3>
    <p class="game-inspector__note">경로는 유지하고 수송력만 다시 계산합니다.</p>
    <table class="dg-table">
      <thead><tr><th scope="col">지표</th><th scope="col" class="dg-num">전일 확정</th><th scope="col" class="dg-num">현재 예상</th></tr></thead>
      <tbody>${operatingComparisonMetrics.map((metric) => `
        <tr><th scope="row">${metricLabels[metric]}</th><td class="dg-num">${operatingMetricText(metric, confirmedValues[metric])}</td><td class="dg-num" data-operating-forecast="${metric}">${operatingMetricText(metric, forecastValues[metric])}</td></tr>`).join("")}
      </tbody>
    </table>
  </section>`;
}
