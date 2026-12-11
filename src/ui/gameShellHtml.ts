import { MAP_THEME_LABELS, MAP_THEMES } from "../design/theme.ts";
import { DEFAULT_TRAIN_TYPE, TRAIN_TYPES, trainCatalog } from "../domain/trainTypes.ts";
import { TRAIN_SYMBOL_LABELS, TRAIN_SYMBOL_STYLES } from "../map/trainRenderer.ts";

/** 화면 방향 설정값. 셸의 설정 셀렉트와 설정 적용 로직이 같은 목록을 쓴다. */
export type ScreenOrientationSetting = "auto" | "landscape" | "portrait";
export const SCREEN_ORIENTATION_SETTINGS: ScreenOrientationSetting[] = ["auto", "landscape", "portrait"];
export const SCREEN_ORIENTATION_LABELS: Record<ScreenOrientationSetting, string> = { auto: "자동", landscape: "가로 고정", portrait: "세로 고정" };

/**
 * 애플리케이션 화면 골격. 별도 UI 프레임워크 없이 정적 HTML을 한 번 주입하고,
 * 주입 후에 DOM 참조와 이벤트를 연결한다. 실제 지도 객체는 이 마크업이 만들어진
 * 뒤에 초기화해야 한다(MOBILE_UX §3 기본 화면 골격).
 */
export function getGameShellHtml() {
  return `
  <main class="game-shell">
    <section id="loadingScreen" class="game-loading" aria-live="polite">
      <div class="game-loading__sign">
        <img class="game-loading__icon" src="/branding/metro-maker-android-icon.png" alt="" />
        <strong class="game-loading__title">메트로 메이커</strong>
      </div>
      <span id="loadingStatus" class="game-loading__status">관제 지도를 준비하고 있습니다</span>
      <span class="dg-meter game-loading__meter" aria-hidden="true"><span id="loadingProgress" class="dg-meter__fill" style="width:0%"></span></span>
    </section>
    <section id="startScreen" class="game-title" aria-labelledby="startTitle">
      <svg class="game-title__bg" viewBox="0 0 844 390" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path class="game-title__river" d="M-20 300 C 200 250 330 330 520 290 S 760 240 870 280"/>
        <rect class="game-title__park" x="560" y="40" width="90" height="60"/><rect class="game-title__park" x="700" y="150" width="70" height="50"/>
        <path class="game-title__casing" d="M380 40 L 470 130 H 640 L 720 210 V 360"/><path class="game-title__line" stroke="#1D5FC2" d="M380 40 L 470 130 H 640 L 720 210 V 360"/>
        <path class="game-title__casing" d="M420 360 V 250 L 520 150 H 820"/><path class="game-title__line" stroke="#1E8A47" style="animation-delay:1.2s" d="M420 360 V 250 L 520 150 H 820"/>
        <path class="game-title__casing" d="M600 20 V 130 L 680 210 H 820"/><path class="game-title__line" stroke="#C8242C" style="animation-delay:2.4s" d="M600 20 V 130 L 680 210 H 820"/>
        <circle class="game-title__st" cx="470" cy="130" r="6"/><circle class="game-title__st game-title__st--x" cx="640" cy="130" r="8"/><circle class="game-title__st" cx="520" cy="150" r="6"/><circle class="game-title__st" cx="720" cy="210" r="6"/><circle class="game-title__st game-title__st--x" cx="680" cy="210" r="8"/><circle class="game-title__st" cx="420" cy="250" r="6"/>
      </svg>
      <div class="game-title__panel">
        <h1 id="startTitle" class="game-title__logo"><img src="/branding/metro-maker-logo-candidate.png" alt="메트로 메이커" /></h1>
        <nav class="game-title__menu" aria-label="메인 메뉴">
          <button id="continueButton" class="game-title__item game-title__item--primary" type="button"><span class="game-title__no" aria-hidden="true">▶</span>이어하기<small id="continueSlotMeta"></small></button>
          <button class="game-title__item" type="button" data-title-open="new"><span class="game-title__no" aria-hidden="true">＋</span>새 게임</button>
          <button class="game-title__item" type="button" data-title-open="load"><span class="game-title__no" aria-hidden="true">≡</span>불러오기<small id="loadSlotCount"></small></button>
          <button class="game-title__item" type="button" data-title-settings><span class="game-title__no" aria-hidden="true">⚙</span>설정</button>
        </nav>
        <p class="game-title__foot">지도 © OpenStreetMap 기여자</p>
      </div>
      <section class="game-title__sheet" data-title-panel="new" hidden aria-labelledby="startNewLabel">
        <header class="game-title__sheet-bar"><h2 id="startNewLabel">새 게임</h2><button class="dg-icon-btn" type="button" data-title-close aria-label="새 게임 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></header>
        <div class="game-title__sheet-body">
          <div class="dg-field" role="group" aria-labelledby="cityPickerLabel">
            <span id="cityPickerLabel" class="dg-field__label">도시</span>
            <select id="citySelect" class="dg-hook" aria-hidden="true" tabindex="-1" hidden></select>
            <div id="cityPicker" class="game-start__cities" role="radiogroup" aria-labelledby="cityPickerLabel"></div>
            <p id="cityNote" class="game-inspector__note">서울: 높은 수요, 강 많음</p>
          </div>
          <div class="dg-field" data-choice-input="modeSelect">
            <span id="modePickerLabel" class="dg-field__label">게임 모드</span>
            <select id="modeSelect" class="dg-hook" aria-hidden="true" tabindex="-1" hidden><option value="sandbox">샌드박스 (자금 무제한)</option><option value="career">커리어 (경영 도전)</option></select>
            <div class="dg-seg game-start__choice" role="radiogroup" aria-labelledby="modePickerLabel">
              <button class="dg-seg__item" type="button" data-choice-value="sandbox" role="radio"><strong>샌드박스</strong><small>자유 건설 · 자금 제한 없음</small></button>
              <button class="dg-seg__item" type="button" data-choice-value="career" role="radio"><strong>커리어</strong><small>자금 관리 · 도시 해금</small></button>
            </div>
          </div>
          <div class="dg-field" data-choice-input="difficultySelect">
            <span id="difficultyPickerLabel" class="dg-field__label">난이도</span>
            <select id="difficultySelect" class="dg-hook" aria-hidden="true" tabindex="-1" hidden><option value="easy">쉬움</option><option value="normal" selected>보통</option><option value="hard">어려움</option></select>
            <div class="dg-seg game-start__choice" role="radiogroup" aria-labelledby="difficultyPickerLabel">
              <button class="dg-seg__item" type="button" data-choice-value="easy" role="radio"><strong>쉬움</strong><small>여유롭게 시작</small><small class="game-start__subsidy">국비 보조 50%</small></button>
              <button class="dg-seg__item" type="button" data-choice-value="normal" role="radio"><strong>보통</strong><small>표준 경영</small><small class="game-start__subsidy">국비 보조 40%</small></button>
              <button class="dg-seg__item" type="button" data-choice-value="hard" role="radio"><strong>어려움</strong><small>도전적인 운영</small><small class="game-start__subsidy">국비 보조 25%</small></button>
            </div>
          </div>
          <label class="dg-field"><span class="dg-field__label">세이브 이름</span><input id="slotNameInput" class="dg-input" value="서울 1호 계획" maxlength="20" placeholder="세이브 이름" autocomplete="off" /></label>
        </div>
        <footer class="game-title__sheet-actions"><button class="dg-btn dg-btn--secondary" type="button" data-title-close>취소</button><button id="newGameButton" class="dg-btn dg-btn--primary" type="button">게임 시작 ▶</button></footer>
      </section>
      <section class="game-title__sheet" data-title-panel="load" hidden aria-labelledby="startLoadLabel">
        <header class="game-title__sheet-bar"><h2 id="startLoadLabel">불러오기</h2><button class="dg-icon-btn" type="button" data-title-close aria-label="불러오기 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></header>
        <div class="game-title__sheet-body"><div id="slotList" class="game-start__slots"></div></div>
      </section>
    </section>

    <section id="map" class="map" aria-label="Korea city rail map"></section>
    
    <!-- 재정 정보판: 왼쪽 위 (docs/design/MOBILE_UX.md §3) -->
    <div id="financePlate" class="dg-hud dg-plate game-plate game-plate--finance" role="group" aria-label="재정과 만족도">
      <button id="financeStatusButton" class="dg-plate__cell" type="button" aria-haspopup="dialog">
        <span class="dg-plate__key game-optional">자금</span>
        <strong id="cashReadout" class="dg-plate__metric">0 억</strong>
        <span class="dg-sr-only">일일 순수익</span>
        <span id="dailyNetReadout" class="game-status-net">0 억</span>
      </button>
      <button id="satisfactionPill" class="dg-plate__cell" type="button" aria-haspopup="dialog">
        <span id="satisfactionIcon" class="game-satisfaction-mark" aria-hidden="true">●</span>
        <span class="dg-sr-only">승객 만족도</span>
        <strong id="satisfactionReadout" class="dg-plate__metric">-</strong>
        <span id="satisfactionLevelReadout" class="dg-plate__key game-optional"></span>
      </button>
    </div>

    <!-- 시간 정보판: 오른쪽 위 -->
    <div id="timePlate" class="dg-hud dg-plate game-plate game-plate--time" role="group" aria-label="시간과 시스템">
      <div class="dg-plate__cell dg-plate__cell--stack">
        <span id="gameDayReadout" class="dg-plate__sub">1일차</span>
        <strong id="gameClockReadout" class="dg-plate__metric">00:00</strong>
      </div>
      <button id="pauseToggleButton" class="dg-plate__cell dg-plate__cell--icon game-pause-cell" type="button" data-paused="true" aria-label="재생">
        <svg class="game-icon-pause" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="3.5" height="12"/><rect x="11.5" y="4" width="3.5" height="12"/></svg>
        <svg class="game-icon-play" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 4 L16 10 L6 16 Z"/></svg>
      </button>
      <button id="speedCycleButton" class="dg-plate__cell game-speed-cell" type="button">×1</button>
      <button id="newsButton" class="dg-plate__cell dg-plate__cell--icon" type="button" aria-label="도시 뉴스">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M4 15 H16 L14.5 12.5 V8.5 A4.5 4.5 0 0 0 5.5 8.5 V12.5 Z M8.5 17.5 H11.5"/></svg>
        <span id="newsBadge" class="dg-count-badge" hidden>0</span>
      </button>
      <button id="menuButton" class="dg-plate__cell dg-plate__cell--icon" type="button" aria-label="메뉴">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 5 H17 M3 10 H17 M3 15 H17"/></svg>
      </button>
    </div>

    <!-- 모드·도구 레일: 왼쪽 가장자리 (docs/design/MOBILE_UX.md §3–§4) -->
    <nav id="workspaceModeBar" class="dg-hud dg-rail game-mode-rail" aria-label="작업 모드와 도구">
      <div class="dg-rail__modes" role="tablist" aria-label="상위 작업 모드">
        <button class="dg-rail__mode" type="button" data-workspace-mode="management" role="tab" aria-selected="true">관리</button>
        <button class="dg-rail__mode" type="button" data-workspace-mode="planning" role="tab" aria-selected="false">기획</button>
        <button class="dg-rail__mode" type="button" data-workspace-mode="construction" role="tab" aria-selected="false">공사</button>
      </div>
      <button id="railModeNowButton" class="dg-rail__mode-now" type="button" aria-expanded="false" aria-label="작업 모드 바꾸기"><span id="railModeMark" class="dg-mode-mark dg-mode-mark--manage" aria-hidden="true"></span><span id="railModeNowLabel">관리</span></button>
      <strong id="workspaceModeReadout" hidden>관리 모드</strong>
      <div id="railTools" class="game-rail-tools" role="group" aria-label="도구">
        <button id="selectTool" class="dg-tool" data-rail-tool type="button" aria-pressed="true" aria-label="지도 탐색"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="miter" aria-hidden="true"><path d="M5 3 L5 15 L8 12 L11 17 L13 16 L10 11 L14 11 Z"/></svg><span>탐색</span></button>
        <button id="routeTool" class="dg-tool" data-rail-tool type="button" aria-pressed="false"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 15 L9 9 H17"/><circle cx="3" cy="15" r="1.5"/><circle cx="17" cy="9" r="1.5"/></svg><span>노선 건설</span></button>
        <button id="stationTool" class="dg-tool" data-rail-tool type="button" aria-pressed="false"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><circle cx="10" cy="10" r="6"/><circle cx="10" cy="10" r="2" fill="currentColor"/></svg><span>역</span></button>
        <button id="transferTool" class="dg-tool" data-rail-tool type="button" aria-pressed="false"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><rect x="2" y="6" width="16" height="8" rx="4"/></svg><span>환승</span></button>
        <button id="depotTool" class="dg-tool" data-rail-tool type="button" aria-pressed="false"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="miter" aria-hidden="true"><path d="M3 17 V8 L10 3 L17 8 V17 Z M7 17 V11 H13 V17"/></svg><span>기지</span></button>
        <button id="extendTool" class="dg-tool" data-rail-tool type="button" aria-pressed="false" aria-label="노선 연장"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 10 H10"/><path d="M13 10 H17" stroke-dasharray="2 2"/><circle cx="11" cy="10" r="2"/></svg><span>연장</span></button>
        <button id="branchTool" class="dg-tool" data-rail-tool type="button" aria-pressed="false" aria-label="분기 추가"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 15 H17 M9 15 L15 5"/></svg><span>분기</span></button>
        <button id="mergeTool" class="dg-tool" data-rail-tool type="button" aria-pressed="false" aria-label="노선 연결"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 6 H8 L12 14 H17 M3 14 H8"/></svg><span>연결</span></button>
        <button id="eraserTool" class="dg-tool dg-tool--destructive" data-rail-tool type="button" aria-pressed="false" aria-label="시설 범위 철거"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M4 6 H16 M8 6 V3 H12 V6 M6 6 L7 17 H13 L14 6"/></svg><span>철거</span></button>
        <button id="manageLineTool" class="dg-tool" data-rail-tool type="button"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M7 5 H17 M7 10 H17 M7 15 H17 M3 5 H4 M3 10 H4 M3 15 H4"/></svg><span>노선 목록</span></button>
        <button id="manageOperationsTool" class="dg-tool" data-rail-tool type="button"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 17 H17 M6 14 V9 M10 14 V5 M14 14 V11"/></svg><span>운영 현황</span></button>
        <button id="analysisButton" class="dg-tool" data-rail-tool type="button" aria-label="운영 분석 열기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 3 V17 H17 M6 13 L9 9 L12 11 L16 5"/></svg><span>운영 분석</span><em id="analysisBadge" class="dg-count-badge" hidden>0</em></button>
        <button id="manageMapTool" class="dg-tool" data-rail-tool type="button"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="miter" aria-hidden="true"><path d="M2 5 L7 3 L13 5 L18 3 V15 L13 17 L7 15 L2 17 Z M7 3 V15 M13 5 V17"/></svg><span>노선도</span></button>
        <button id="planOverviewButton" class="dg-tool" data-rail-tool type="button" aria-label="계획 목록 열기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 3 H17 V17 H3 Z M6 7 L8 9 L11 6 M6 13 H14"/></svg><span>계획 목록</span></button>
        <button id="constructionOverviewButton" class="dg-tool" data-rail-tool type="button" aria-label="공사 목록 열기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 17 H17 M5 17 V9 L10 5 L15 9 V17 M8 17 V12 H12 V17"/></svg><span>공사 목록</span></button>
        <!-- 현재 어떤 모드에서도 노출하지 않는 도구. 기능 연결을 유지하려고 남겨 둔다. -->
        <button id="expressButton" class="dg-tool" data-rail-tool type="button" aria-pressed="false" aria-label="급행 운행 설정" hidden><span id="expressButtonLabel">급행 해금</span></button>
        <button id="planningModeButton" class="dg-tool" data-rail-tool type="button" aria-pressed="false" hidden><span>계획</span></button>
        <button id="editTool" class="dg-tool" data-rail-tool type="button" aria-pressed="false" aria-label="노선 경로 수정" hidden><span>경로 편집</span></button>
        <button id="diagramToolButton" class="dg-tool" data-rail-tool type="button" hidden><span>노선도</span></button>
      </div>
      <button id="modifyToolsButton" class="dg-tool game-rail-more" type="button" aria-expanded="false" aria-controls="modifyToolsCard" hidden><svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="3" y="9" width="3" height="3"/><rect x="8.5" y="9" width="3" height="3"/><rect x="14" y="9" width="3" height="3"/></svg><span id="railMoreLabel">더보기</span></button>
    </nav>

    <section id="modifyToolsCard" class="dg-hud dg-panel game-rail-overflow" hidden aria-label="추가 도구">
      <p class="dg-panel__section-label">더보기</p>
      <div id="railOverflowTools" class="game-rail-overflow-tools" role="group" aria-label="추가 도구"></div>
    </section>

    <!-- 모드 배너: 현재 모드 · 도구 -->
    <div id="modeBanner" class="dg-hud dg-mode-banner game-mode-banner" role="status"><span id="modeBannerMark" class="dg-mode-mark dg-mode-mark--manage" aria-hidden="true"></span><span id="modeBannerText">관리 · 탐색</span></div>

    <!-- Map controls -->
    <div class="dg-hud dg-map-controls game-map-controls" aria-label="지도 컨트롤">
      <details class="game-layer-menu">
        <summary class="dg-icon-btn" aria-label="지도 레이어" title="지도 레이어">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="miter" aria-hidden="true"><path d="M10 3 L18 7 L10 11 L2 7 Z M2 11 L10 15 L18 11"/></svg>
        </summary>
        <div class="dg-panel game-layer-panel">
          <p class="dg-panel__section-label">지도 레이어</p>
          <button class="dg-tool game-layer-toggle" data-layer="rail" type="button" aria-pressed="true"><span class="game-layer-sample game-layer-sample--rail" aria-hidden="true"></span><span>기존 철도</span></button>
          <button class="dg-tool game-layer-toggle" data-layer="administrative" type="button" aria-pressed="true"><span class="game-layer-sample game-layer-sample--region" aria-hidden="true"></span><span>행정구역</span></button>
          <button class="dg-tool game-layer-toggle" data-layer="population" type="button" aria-pressed="false"><span class="game-layer-sample game-layer-sample--population" aria-hidden="true"></span><span>인구 밀도</span></button>
          <div class="game-density-legend" aria-label="인구 밀도 범례: 낮음에서 높음"><span>낮음</span><i aria-hidden="true"></i><span>높음</span></div>
        </div>
      </details>
    </div>

    <!-- History: 엄지 영역 -->
    <div class="dg-hud dg-map-controls game-history-controls" role="group" aria-label="작업 이력">
      <button id="undoButton" class="dg-icon-btn" type="button" aria-label="실행 취소" title="실행 취소">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M7 5 L3 9 L7 13 M3 9 H12 A4 4 0 0 1 12 17 H9"/></svg>
      </button>
      <button id="redoButton" class="dg-icon-btn" type="button" aria-label="다시 실행" title="다시 실행">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M13 5 L17 9 L13 13 M17 9 H8 A4 4 0 0 0 8 17 H11"/></svg>
      </button>
    </div>

    <label id="eraserSizeControl" class="dg-hud dg-plate game-bottom-bar" hidden><span class="dg-plate__cell dg-plate__key">철거 범위</span><span class="dg-plate__cell game-bottom-bar__range"><input id="eraserSizeRange" type="range" min="12" max="48" step="4" value="20" aria-label="철거 범위" /><output id="eraserSizeValue" class="dg-plate__metric">20</output></span></label>




    <!-- 노선 설정: 그리는 동안 레일 오른쪽에 두는 보조 패널 -->
    <section id="routeSettingsCard" class="dg-hud dg-panel game-side-panel" hidden aria-labelledby="routeSettingsTitle">
      <header class="dg-panel__header">
        <span id="routeSettingsHeaderSwatch" class="game-color-swatch" aria-hidden="true"></span>
        <h2 id="routeSettingsTitle" class="dg-panel__title"><span id="routeSettingsHeaderName">노선 설정</span></h2>
        <div class="dg-panel__header-end"><button id="routeSettingsExpandButton" class="dg-icon-btn game-side-panel__expand" type="button" aria-expanded="false" aria-controls="routeSettingsCard" aria-label="노선 설정 펼치기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 8 L10 13 L15 8"/></svg></button><button id="closeRouteSettingsButton" class="dg-icon-btn" type="button" aria-label="노선 설정 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
      </header>
      <div class="dg-panel__body">
        <section id="routeSettingsTarget" class="dg-panel__section" hidden>
          <p id="routeSettingsTargetKicker" class="dg-panel__section-label">수정 대상</p>
          <div class="game-inspector__route"><span id="routeSettingsTargetSwatch" class="game-color-swatch game-color-swatch--target" aria-hidden="true"></span><strong id="routeSettingsTargetName">노선을 선택하세요</strong></div>
          <p id="routeSettingsTargetMeta" class="game-inspector__note">지도에서 대상 노선을 선택하면 여기에 표시됩니다.</p>
          <div id="routeSettingsTargetList" class="game-route-list game-route-picker" role="group" aria-label="연장할 노선" hidden></div>
        </section>
        <section id="routeSettingsEditFields" class="dg-panel__section game-side-panel__fields">
          <label id="draftRouteTrainTypeField" class="dg-field"><span class="dg-field__label">차종 (건설 후 변경 불가)</span><select id="draftRouteTrainTypeSelect" class="dg-input">${TRAIN_TYPES.map((type) => `<option value="${type}"${type === DEFAULT_TRAIN_TYPE ? " selected" : ""}>${trainCatalog[type].label} · ${trainCatalog[type].minCars}~${trainCatalog[type].maxCars}량 · ${trainCatalog[type].speedKmh}km/h</option>`).join("")}</select></label>
          <label class="dg-field"><span class="dg-field__label">이름</span><input id="draftRouteNameInput" class="dg-input" type="text" maxlength="32" placeholder="비우면 자동 이름" autocomplete="off" enterkeyhint="done" /></label>
          <div class="dg-field game-color-field" data-color-input="draftRouteColorInput">
            <span class="dg-field__label">노선 색</span>
            <input id="draftRouteColorInput" type="color" value="#3277ff" tabindex="-1" aria-hidden="true" hidden />
            <button type="button" class="dg-btn dg-btn--secondary dg-btn--compact game-color-trigger" data-open-color-picker="draftRouteColorInput"><span class="game-color-swatch" aria-hidden="true"></span><span data-color-value>#3277FF</span><span class="game-color-trigger__action" aria-hidden="true">›</span><span class="dg-sr-only">색 바꾸기</span></button>
          </div>
        </section>
      </div>
    </section>

    <div id="colorPickerDialog" class="dg-hud dg-scrim game-color-picker" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="colorPickerTitle">
        <header class="dg-panel__header">
          <h2 id="colorPickerTitle" class="dg-panel__title">노선 색</h2>
          <div class="dg-panel__header-end"><button id="closeColorPickerButton" class="dg-icon-btn" type="button" aria-label="색상 선택 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <section class="dg-panel__section">
            <div id="colorPreview" class="game-color-preview">
              <span class="game-color-preview__line" aria-hidden="true"></span>
              <span class="dg-line-mark dg-line-mark--lg game-color-preview__mark" aria-hidden="true">1</span>
              <strong id="colorHexReadout" class="dg-text-metric">#4CE0C3</strong>
            </div>
          </section>
          <section class="dg-panel__section game-color-picker__controls">
            <div class="game-slider-row">
              <label class="dg-field__label" for="colorHueRange">색조</label>
              <input id="colorHueRange" type="range" min="0" max="360" value="180" />
              <output id="colorHueValue" for="colorHueRange" class="dg-row__value">180°</output>
            </div>
            <div class="game-slider-row">
              <label class="dg-field__label" for="colorSaturationRange">채도</label>
              <input id="colorSaturationRange" type="range" min="0" max="100" value="70" />
              <output id="colorSaturationValue" for="colorSaturationRange" class="dg-row__value">70%</output>
            </div>
            <div class="game-slider-row">
              <label class="dg-field__label" for="colorLightnessRange">밝기</label>
              <input id="colorLightnessRange" type="range" min="0" max="100" value="55" />
              <output id="colorLightnessValue" for="colorLightnessRange" class="dg-row__value">55%</output>
            </div>
            <label class="dg-field"><span class="dg-field__label">색상값 (HEX)</span><input id="colorHexInput" class="dg-input" type="text" maxlength="7" inputmode="text" autocomplete="off" spellcheck="false" /></label>
          </section>
        </div>
        <div class="dg-panel__actions">
          <button id="cancelColorPickerButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">취소</button>
          <button id="applyColorPickerButton" class="dg-btn dg-btn--primary dg-panel__actions-push" type="button">색 적용</button>
        </div>
      </section>
    </div>

    <section id="operatingServiceMapEditBar" class="dg-hud dg-plate game-bottom-bar" aria-label="지도 정차역 편집" hidden>
      <div class="dg-plate__cell dg-plate__cell--stack game-bottom-bar__summary">
        <strong id="operatingServiceMapEditCount" class="dg-plate__metric">정차 0 · 통과 0</strong>
        <span class="dg-plate__sub">역을 눌러 정차/통과 · 기점·종점은 필수</span>
      </div>
      <button id="cancelOperatingServiceMapEditButton" class="dg-plate__cell" type="button">취소</button>
      <button id="applyOperatingServiceMapEditButton" class="dg-plate__cell dg-plate__cell--on" type="button">완료</button>
    </section>

    <!-- 노선 목록: 레일 오른쪽 보조 패널 -->
    <section id="leftRouteWindow" class="dg-hud dg-panel game-side-panel" hidden aria-labelledby="leftRouteTitle">
      <header class="dg-panel__header">
        <svg class="dg-panel__icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M7 5 H17 M7 10 H17 M7 15 H17 M3 5 H4 M3 10 H4 M3 15 H4"/></svg>
        <h2 id="leftRouteTitle" class="dg-panel__title">노선 목록</h2>
        <div class="dg-panel__header-end"><button id="closeLeftRouteWindowButton" class="dg-icon-btn" type="button" aria-label="노선 목록 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
      </header>
      <div class="dg-panel__body">
        <section class="dg-panel__section">
          <div class="dg-row"><span class="dg-row__label">운행 노선</span><strong id="leftRouteTotalCount" class="dg-row__value">0개</strong></div>
          <div class="dg-row"><span class="dg-row__label">총 연장</span><strong id="leftRouteTotalKm" class="dg-row__value">0 km</strong></div>
        </section>
        <div id="leftRouteList" class="game-route-list"></div>
      </div>
      <div class="dg-panel__actions"><button id="leftRouteNewButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">＋ 새 노선 건설</button></div>
    </section>


    <section class="economy-panel" hidden aria-live="polite">
      <div><span>수요</span><strong id="demandReadout">0</strong></div>
      <label><span>요금</span><input id="fareInput" type="number" min="900" max="4200" step="50" value="1450" /></label>
      <button id="autoFareButton" type="button" class="ops-button active" aria-pressed="true">자동</button>
      <button id="loanButton" type="button" class="ops-button">대출</button>
      <button id="repayButton" type="button" class="ops-button">상환</button>
    </section>




    <div id="regionPurchaseDialog" class="dg-hud dg-scrim game-region-purchase" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="regionPurchaseTitle">
        <header class="dg-panel__header">
          <span id="regionPurchaseTag" class="dg-tag">시·군</span>
          <h2 id="regionPurchaseTitle" class="dg-panel__title">지역 구매</h2>
          <div class="dg-panel__header-end"><button id="closeRegionPurchaseButton" class="dg-icon-btn" type="button" aria-label="지역 구매 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <section class="dg-panel__section">
            <p id="regionPurchaseDescription" class="game-inspector__note">지도에서 구매할 시·군을 선택하세요.</p>
            <div class="game-region-purchase__metrics">
              <div><span>주민등록인구</span><strong id="regionPurchasePopulation">-</strong></div>
              <div><span>매입가</span><strong id="regionPurchasePrice">-</strong></div>
              <div><span>구매 후 잔액</span><strong id="regionPurchaseBalance">-</strong></div>
            </div>
            <p id="regionPurchaseStatus" class="game-region-purchase__status" role="status"></p>
            <p class="game-inspector__note">인구는 행정안전부 주민등록인구통계 기준입니다. 구매한 지역 안에서만 노선·역·차량기지를 지을 수 있습니다.</p>
          </section>
        </div>
        <div class="dg-panel__actions">
          <button id="cancelRegionPurchaseButton" class="dg-btn dg-btn--secondary" type="button">닫기</button>
          <button id="confirmRegionPurchaseButton" class="dg-btn dg-btn--primary dg-panel__actions-push" type="button">구매</button>
        </div>
      </section>
    </div>

    <div id="settingsDialog" class="dg-hud dg-scrim game-settings" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="settingsTitle">
        <header class="dg-panel__header">
          <h2 id="settingsTitle" class="dg-panel__title">게임 설정</h2>
          <div class="dg-panel__header-end"><button id="closeSettingsButton" class="dg-icon-btn" type="button" aria-label="설정 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <section class="dg-panel__section">
            <h3 class="dg-panel__section-label">화면</h3>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="mapThemeSelect"><strong>지도 테마</strong><small>종이: 밝은 지도(기본) · 먹: 어두운 지도</small></label>
              <select class="dg-input game-setting-row__select" id="mapThemeSelect">${MAP_THEMES.map((theme) => `<option value="${theme}">${MAP_THEME_LABELS[theme]}</option>`).join("")}</select>
            </div>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="screenOrientationSelect"><strong>화면 방향</strong><small>자동: 폰의 자동 회전 설정을 따름 · 가로·세로: 그 방향으로 고정</small></label>
              <select class="dg-input game-setting-row__select" id="screenOrientationSelect">${SCREEN_ORIENTATION_SETTINGS.map((mode) => `<option value="${mode}">${SCREEN_ORIENTATION_LABELS[mode]}</option>`).join("")}</select>
            </div>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="trainStyleSelect"><strong>열차 모양</strong><small>캡슐: 진행 방향으로 눕힘 · 편성: 칸 수 표시 · 노선 배지: 노선 번호 · 집: 뾰족한 머리가 진행 방향</small></label>
              <select class="dg-input game-setting-row__select" id="trainStyleSelect">${TRAIN_SYMBOL_STYLES.map((style) => `<option value="${style}">${TRAIN_SYMBOL_LABELS[style]}</option>`).join("")}</select>
            </div>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="reducedMotionToggle"><strong>모션 감소</strong><small>화면 전환과 애니메이션 축소</small></label>
              <input class="game-setting-row__check" id="reducedMotionToggle" type="checkbox" />
            </div>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="performanceSelect"><strong>성능</strong><small>열차 표시와 지도 자원 사용량</small></label>
              <select class="dg-input game-setting-row__select" id="performanceSelect"><option value="balanced">균형</option><option value="battery">절전</option></select>
            </div>
          </section>
          <section class="dg-panel__section">
            <h3 class="dg-panel__section-label">피드백</h3>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="soundToggle"><strong>효과음</strong><small>건설과 조작 피드백</small></label>
              <input class="game-setting-row__check" id="soundToggle" type="checkbox" checked />
            </div>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="hapticsToggle"><strong>진동</strong><small>지원 기기에서 촉각 피드백</small></label>
              <input class="game-setting-row__check" id="hapticsToggle" type="checkbox" checked />
            </div>
          </section>
          <section class="dg-panel__section">
            <h3 class="dg-panel__section-label">게임</h3>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="sandboxConstructionTimeToggle"><strong>샌드박스 공사 기간</strong><small>샌드박스에서도 공사와 개통 절차 사용</small></label>
              <input class="game-setting-row__check" id="sandboxConstructionTimeToggle" type="checkbox" />
            </div>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="autoStationNamingToggle"><strong>역 이름 자동 생성</strong><small>1km 안 가장 가까운 실제 역 → 동네명 → 주변 시설</small></label>
              <input class="game-setting-row__check" id="autoStationNamingToggle" type="checkbox" checked />
            </div>
          </section>
          <section class="dg-panel__section">
            <h3 class="dg-panel__section-label">저장</h3>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="autoSaveToggle"><strong>자동 저장</strong><small>현재 슬롯을 설정한 주기로 저장</small></label>
              <input class="game-setting-row__check" id="autoSaveToggle" type="checkbox" checked />
            </div>
            <div class="game-setting-row">
              <label class="game-setting-row__text" for="autoSaveIntervalSelect"><strong>자동 저장 주기</strong><small>자동 저장이 켜졌을 때 적용</small></label>
              <select class="dg-input game-setting-row__select" id="autoSaveIntervalSelect"><option value="30">30초</option><option value="60">1분</option><option value="180">3분</option><option value="300">5분</option></select>
            </div>
            <div class="game-setting-row"><span id="cacheReadout" class="game-setting-row__text"><small>지도 캐시 확인 중</small></span><button id="clearCacheButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button"><span>캐시 정리</span></button></div>
          </section>
        </div>
      </section>
    </div>

    <div id="financeDialog" class="dg-hud dg-scrim game-finance" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="financeTitle">
        <header class="dg-panel__header">
          <h2 id="financeTitle" class="dg-panel__title">자금과 재정</h2>
          <div class="dg-panel__header-end"><button id="closeFinanceButton" class="dg-icon-btn" type="button" aria-label="재정 관리 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <section class="dg-panel__section">
            <h3 class="dg-panel__section-label">현황</h3>
            <div class="dg-row"><span class="dg-row__label">보유 자금</span><strong id="financeCashReadout" class="dg-row__value dg-row__value--metric">0 억</strong></div>
            <div class="dg-row"><span class="dg-row__label">오늘 순수익</span><strong id="financeDailyNetReadout" class="dg-row__value game-status-net">0 억</strong></div>
            <div class="dg-row"><span class="dg-row__label">대출 잔액</span><strong id="financeLoanReadout" class="dg-row__value">0 억</strong></div>
            <div class="dg-row"><span class="dg-row__label">일일 수송 수요</span><strong id="financeDemandReadout" class="dg-row__value">0 명</strong></div>
          </section>
          <div id="financeForecastContent"></div>
          <section class="dg-panel__section">
            <h3 class="dg-panel__section-label">대출</h3>
            <p id="financeLoanNote" class="game-inspector__note">사업 확장을 위해 대출을 받거나 기존 대출을 상환합니다. 실행 전에 금액과 실행 후 잔액을 확인합니다.</p>
            <div class="game-finance__actions">
              <button id="dialogLoanButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">대출 받기…</button>
              <button id="dialogRepayButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">상환하기…</button>
            </div>
          </section>
          <section class="dg-panel__section game-menu__links">
            <button id="openStatisticsFromFinanceButton" class="dg-tool" type="button"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 17 H17 M6 14 V9 M10 14 V5 M14 14 V11"/></svg><span>노선별 운영 현황 보기</span></button>
          </section>
        </div>
      </section>
    </div>

    <div id="satisfactionDialog" class="dg-hud dg-scrim game-report" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="satisfactionDialogTitle">
        <header class="dg-panel__header">
          <h2 id="satisfactionDialogTitle" class="dg-panel__title">승객 만족도</h2>
          <div class="dg-panel__header-end"><button id="closeSatisfactionButton" class="dg-icon-btn" type="button" aria-label="승객 만족도 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div id="satisfactionDialogContent" class="dg-panel__body"></div>
      </section>
    </div>

    <!-- 알림 묶음: 위쪽 가운데. 오류 배너 → 튜토리얼 → 토스트 순으로 쌓는다 -->
    <div class="dg-hud game-notice-stack">
      <div id="errorBanner" class="dg-hud dg-banner dg-banner--danger game-error-banner" hidden role="alert"><span class="dg-banner__icon" aria-hidden="true">✕</span><span id="errorMessage">일시적인 오류가 발생했습니다.</span><span class="dg-banner__actions"><button id="errorRetryButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">재시도</button><button id="errorDismissButton" class="dg-icon-btn" type="button" aria-label="오류 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></span></div>
      <section id="tutorialPanel" class="dg-hud dg-panel game-tutorial" hidden aria-live="polite" aria-labelledby="tutorialTitle">
        <div class="dg-panel__section game-tutorial__body">
          <span class="dg-tag" id="tutorialStep">01 / 10</span>
          <div class="game-tutorial__copy"><strong id="tutorialTitle" class="dg-text-sign">지도를 움직여 보세요</strong><p id="tutorialText">한 손가락으로 이동하고 두 손가락으로 확대하세요.</p><small id="tutorialFeedback">직접 조작하면 다음 단계가 열립니다.</small></div>
        </div>
        <div class="dg-panel__actions"><button id="tutorialSkipButton" class="dg-btn dg-btn--quiet dg-btn--compact" type="button" aria-label="튜토리얼 건너뛰기">건너뛰기</button><button id="tutorialNextButton" class="dg-btn dg-btn--primary dg-btn--compact dg-panel__actions-push" type="button">확인</button></div>
      </section>
      <aside id="eventNotice" class="dg-hud dg-banner game-event-notice" hidden role="status" aria-live="polite">
        <span id="eventNoticeMark" class="dg-banner__icon" aria-hidden="true">▲</span>
        <span class="game-event-notice__text"><strong id="eventNoticeTitle"></strong><small id="eventNoticeMeta"></small></span>
        <span class="dg-banner__actions"><button id="eventNoticeFocusButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">지도에서</button><button id="eventNoticeCloseButton" class="dg-icon-btn" type="button" aria-label="이벤트 안내 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></span>
        <span id="eventNoticeTimer" class="game-event-notice__timer" aria-hidden="true"></span>
      </aside>
      <div id="toast" class="dg-hud dg-toast game-toast" hidden role="status"></div>
    </div>

    <!-- 건설·철거 검토: 오른쪽 아래 inspector 자리. 확정은 오른쪽 아래 엄지 위치 (MOBILE_UX §7.2) -->
    <aside id="constructionPreviewPanel" class="dg-hud dg-panel game-inspector game-review" hidden aria-live="polite" aria-labelledby="constructionPreviewTitle">
      <header class="dg-panel__header">
        <svg class="dg-panel__icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M3 15 L9 9 H17"/><circle cx="3" cy="15" r="1.5"/><circle cx="17" cy="9" r="1.5"/></svg>
        <h2 id="constructionPreviewTitle" class="dg-panel__title">건설 검토</h2>
        <span id="constructionPreviewKicker" class="dg-tag game-review__tag">공사</span>
        <span id="constructionPreviewAlert" class="dg-tag game-review__alert" hidden></span>
        <div class="dg-panel__header-end"><button id="minimizeConstructionPreviewButton" class="dg-icon-btn game-review__minimize" type="button" aria-expanded="true" aria-controls="constructionPreviewDetails" aria-label="검토 창 접기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 8 L10 13 L15 8"/></svg></button><button id="closeConstructionPreviewButton" class="dg-icon-btn" type="button" aria-label="검토 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
      </header>
      <div class="game-inspector__content">
        <div id="constructionPreviewDetails" class="dg-panel__body">
          <section class="dg-panel__section">
            <p id="constructionPreviewSubtitle" class="game-inspector__note">범위와 비용을 확인한 뒤 확정하세요.</p>
          <div class="dg-row"><span id="previewTotalCostLabel" class="dg-row__label">예상 총비용</span><span id="previewTotalCost" class="dg-row__value dg-row__value--metric">0억</span></div>
          <div class="dg-row"><span id="previewBalanceLabel" class="dg-row__label">건설 후 잔액</span><span id="previewBalance" class="dg-row__value">0억</span></div>
          <div class="dg-row"><span id="previewDurationLabel" class="dg-row__label">예상 공기</span><span id="previewDuration" class="dg-row__value">0일</span></div>
          </section>
          <section class="dg-panel__section">
          <div class="dg-row"><span id="previewLengthLabel" class="dg-row__label">총 길이</span><span id="previewLength" class="dg-row__value">0m</span></div>
          <div class="dg-row"><span id="previewBaseCostLabel" class="dg-row__label">기본 건설비</span><span id="previewBaseCost" class="dg-row__value">0억</span></div>
          <div class="dg-row"><span id="previewMountainLabel" class="dg-row__label">산악 구간</span><span id="previewMountain" class="dg-row__value">없음</span></div>
          <div class="dg-row"><span id="previewRiverCountLabel" class="dg-row__label">강 통과</span><span id="previewRiverCount" class="dg-row__value">없음</span></div>
          <div class="dg-row"><span id="previewStationCountLabel" class="dg-row__label">역 연결/설치</span><span id="previewStationCount" class="dg-row__value">0개</span></div>
          <div class="dg-row"><span id="previewDepotConnectionLabel" class="dg-row__label">차량기지 연결</span><span id="previewDepotConnection" class="dg-row__value">미연결</span></div>
          </section>
          <section id="riverChoiceList" class="dg-panel__section" hidden></section>
          <section id="constructionWarnings" class="dg-panel__section game-review__warnings"></section>
        </div>
        <div class="dg-panel__actions">
          <button id="cancelConstructionButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">취소</button>
          <strong id="headerPreviewCost" class="game-review__cost dg-panel__actions-push">0억</strong>
          <button id="confirmConstructionButton" data-sound="result" class="dg-btn dg-btn--primary" type="button" disabled>건설 확정</button>
        </div>
      </div>
      <!-- 이전 최소화 머리글용 확정 버튼. 동작 연결을 유지하려고 숨겨 둔다. -->
      <button id="headerConfirmConstructionButton" data-sound="result" class="dg-hook" type="button" hidden>건설 확정</button>
    </aside>

    <section id="diagramScreen" class="dg-workspace game-workspace game-diagram" hidden aria-labelledby="diagramTitle">
      <header class="dg-workspace__bar game-diagram__bar">
        <h2 id="diagramTitle" class="dg-workspace__title">노선도</h2>
        <span id="diagramCompanyName" class="game-workspace__sub game-workspace__title">서울 철도망</span>
        <span class="game-workspace__clock" data-workspace-clock></span>
        <label class="game-diagram__search"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13 L17 17"/></svg><input id="diagramSearchInput" class="dg-input game-diagram__search-input" type="search" placeholder="역 이름 검색" autocomplete="off" /></label>
        <div class="game-diagram__normal-actions">
          <div class="dg-seg game-diagram__viewmode" role="group" aria-label="보기 모드">
            <button type="button" class="dg-seg__item" data-diagram-mode="print" aria-pressed="true">인쇄</button>
            <button type="button" class="dg-seg__item" data-diagram-mode="congestion" aria-pressed="false">혼잡</button>
            <button type="button" class="dg-seg__item" data-diagram-mode="demand" aria-pressed="false">수요</button>
            <button type="button" class="dg-seg__item" data-diagram-mode="service" aria-pressed="false">운행</button>
          </div>
          <button id="diagramEditButton" class="dg-btn dg-btn--secondary dg-btn--compact game-diagram__header-edit" type="button" aria-pressed="false">편집</button>
          <button id="diagramExportButton" class="dg-icon-btn game-diagram__export-icon" type="button" aria-label="노선도 저장·내보내기" title="저장·내보내기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 3 H14 L17 6 V17 H3 Z"/><path d="M6 3 V8 H13 V3"/><path d="M6 17 V12 H14 V17"/></svg></button>
        </div>
        <div class="game-diagram__header-edit-actions">
          <button id="diagramUndoButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">↶ 되돌리기</button>
          <button id="diagramRedoButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">↷ 다시</button>
          <button id="diagramEditDoneButton" class="dg-btn dg-btn--primary dg-btn--compact" type="button">완료</button>
        </div>
        <button id="closeDiagramButton" class="dg-icon-btn" type="button" aria-label="노선도 닫고 지도로"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button>
      </header>
      <div class="game-diagram__body">
        <div class="game-diagram__canvas">
          <svg id="metroDiagramSvg" viewBox="0 0 1800 1000" role="img" aria-labelledby="diagramSvgTitle diagramSvgDescription">
            <title id="diagramSvgTitle">자동 생성 지하철 노선도</title>
            <desc id="diagramSvgDescription">실제 노선, 분기, 급행 정차역과 환승 그룹을 현재 운행 구조에 맞춰 단순화한 노선도</desc>
            <g id="diagramBackgroundLayer"></g>
            <g id="diagramRouteLayer"></g>
            <g id="diagramStationLayer"></g>
            <g id="diagramTrainLayer"></g>
            <g id="diagramLabelLayer"></g>
            <g id="diagramCompanyLayer"></g>
          </svg>
          <p id="diagramEmptyState" class="game-diagram__empty" hidden><strong>표시할 노선이 없습니다</strong><span>실제 노선과 역을 건설하면 노선도가 자동으로 만들어집니다.</span></p>
          <span id="diagramScaleNote" class="game-diagram__scale-note"></span>
          <div class="game-diagram__zoom" role="group" aria-label="확대·축소">
            <button id="diagramZoomInButton" type="button" aria-label="확대">+</button>
            <button id="diagramZoomOutButton" type="button" aria-label="축소">−</button>
            <button id="diagramZoomFitButton" type="button" aria-label="전체 보기">전체</button>
          </div>
        </div>
        <aside class="game-diagram__side" aria-label="노선도 설정">
          <div id="diagramSheetHandle" class="game-diagram__sheet-handle" role="separator" aria-orientation="horizontal" aria-label="설정 시트 높이 조절(끌거나 ↑·↓)" tabindex="0"></div>
          <div class="dg-seg game-diagram__viewmode game-diagram__viewmode--sheet" role="group" aria-label="보기 모드">
            <button type="button" class="dg-seg__item" data-diagram-mode="print" aria-pressed="true">인쇄</button>
            <button type="button" class="dg-seg__item" data-diagram-mode="congestion" aria-pressed="false">혼잡</button>
            <button type="button" class="dg-seg__item" data-diagram-mode="demand" aria-pressed="false">수요</button>
            <button type="button" class="dg-seg__item" data-diagram-mode="service" aria-pressed="false">운행</button>
          </div>
          <section id="diagramStationCard" class="game-diagram__card" hidden></section>
          <section id="diagramEditPanel" class="game-diagram__edit-panel" hidden></section>
          <section id="diagramCongestionPanel" class="game-diagram__mode-panel" hidden>
            <h3 class="dg-panel__section-label">혼잡 구간 · 누르면 그 구간으로</h3>
            <ol id="diagramCongestionRank" class="game-diagram__rank"></ol>
          </section>
          <section id="diagramServicePanel" class="game-diagram__mode-panel" hidden></section>
          <div id="diagramModeLegend" class="game-diagram__mode-legend" hidden></div>
          <h3 class="dg-panel__section-label">표시 노선 · 누르면 흐리게</h3>
          <div id="diagramRouteLegend" class="game-diagram__chips" aria-label="노선 색상과 누르면 흐리게"></div>
          <div class="game-diagram__sheet-actions">
            <button id="diagramSheetEditButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">배치 편집</button>
          </div>
          <details id="diagramSettingsDetails" class="game-diagram__settings" open>
            <summary class="dg-panel__section-label">설정 · 범례</summary>
            <label class="dg-field"><span class="dg-field__label">표시 노선</span><select id="diagramRouteFilter" class="dg-input"></select></label>
            <label class="dg-field"><span class="dg-field__label">배경</span><select id="diagramBackgroundSelect" class="dg-input">
              <option value="theme">지도 테마 따름</option><option value="dark">어두운 바탕</option><option value="light">밝은 바탕</option><option value="blueprint">청사진</option>
            </select></label>
            <div class="game-diagram__checks">
              <label class="game-check"><input id="diagramLabelsToggle" type="checkbox" checked /><span>역 이름</span></label>
              <label class="game-check"><input id="diagramCompanyToggle" type="checkbox" checked /><span>철도망 정보</span></label>
            </div>
            <p class="game-inspector__note">「편집」을 켜야 역을 옮길 수 있습니다. 옮긴 역은 그 자리에 고정되고 세이브에 저장되며, 「자동 재배치」로 모두 되돌립니다. 빈 곳을 끌면 이동, 휠·두 손가락으로 확대합니다.</p>
            <div class="game-diagram__actions">
              <button id="fitDiagramButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">전체 보기</button>
              <button id="resetDiagramLayoutButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">자동 재배치</button>
              <button id="importShareJsonButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">공유 이미지 불러오기…</button>
            </div>
            <!-- 노선도 PNG(안에 공유 데이터가 들어 있다). 예전에 저장한 공유 JSON도 계속 읽는다. -->
            <input id="importShareJsonInput" type="file" accept="image/png,.png,application/json,.json" hidden />
            <h3 class="dg-panel__section-label">범례</h3>
            <ul class="game-diagram__legend">
              <!-- 노선도와 같은 기호(src/diagram/schematicRender.ts). 노선 색 자리는 보조 글자색으로 보인다. -->
              <li><svg class="game-diagram__symbol" viewBox="0 0 28 28" aria-hidden="true"><path d="M2 14 H26" stroke="currentColor" stroke-width="5"/><circle cx="14" cy="14" r="6" fill="var(--surface-0)" stroke="currentColor" stroke-width="3"/></svg>일반역</li>
              <li><svg class="game-diagram__symbol" viewBox="0 0 28 28" aria-hidden="true"><path d="M2 14 H26" stroke="currentColor" stroke-width="5"/><circle cx="14" cy="14" r="6" fill="var(--surface-0)" stroke="currentColor" stroke-width="3"/><circle cx="14" cy="14" r="2.5" fill="var(--text-1)"/></svg>급행 정차역</li>
              <li><svg class="game-diagram__symbol" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="9" fill="var(--surface-0)" stroke="var(--text-1)" stroke-width="3"/></svg>환승역</li>
              <li><svg class="game-diagram__symbol" viewBox="0 0 28 28" aria-hidden="true"><rect x="5" y="5" width="18" height="18" rx="2" fill="currentColor"/><text x="14" y="19" text-anchor="middle" font-size="12" font-weight="800" fill="var(--surface-0)">1</text></svg>종착역 노선 표지</li>
              <li><svg class="game-diagram__symbol" viewBox="0 0 28 28" aria-hidden="true"><path d="M1 14 H27" stroke="currentColor" stroke-width="5" stroke-dasharray="7 4"/></svg>공사 중 노선</li>
            </ul>
          </details>
          <p id="diagramStatus" class="game-inspector__note">자동 배치</p>
        </aside>
      </div>
      <div id="diagramExportSheet" class="dg-scrim game-diagram__export-scrim" hidden>
        <div class="game-diagram__export" role="dialog" aria-modal="true" aria-label="노선도 내보내기">
          <div class="game-diagram__export-preview">
            <span id="diagramExportPreviewLabel" class="dg-panel__section-label">미리보기</span>
            <div id="diagramExportPreview" class="game-diagram__export-thumb"></div>
            <p id="diagramExportSize" class="game-inspector__note"></p>
            <p class="game-inspector__note">이미지 안에 노선도 배치와 계획이 함께 저장됩니다. 다른 세이브에서 「공유 이미지 불러오기」로 이 이미지를 열면 그대로 가져옵니다. 메신저로 보낼 때는 사진이 아니라 파일로 보내야 데이터가 지워지지 않습니다.</p>
          </div>
          <div class="game-diagram__export-form">
            <h3 class="dg-panel__title">노선도 내보내기</h3>
            <label class="dg-field"><span class="dg-field__label">제목</span><input id="diagramExportTitle" class="dg-input" type="text" /></label>
            <div class="dg-field"><span class="dg-field__label">비율</span>
              <div class="dg-seg" role="group" aria-label="내보내기 비율">
                <button type="button" class="dg-seg__item" data-export-ratio="screen" aria-pressed="false">화면 그대로</button>
                <button type="button" class="dg-seg__item" data-export-ratio="wide" aria-pressed="true">가로 16:9</button>
                <button type="button" class="dg-seg__item" data-export-ratio="square" aria-pressed="false">정사각</button>
                <button type="button" class="dg-seg__item" data-export-ratio="a3" aria-pressed="false">A3 인쇄</button>
              </div>
            </div>
            <div class="game-diagram__export-checks">
              <label class="game-check"><input type="checkbox" data-export-include="title" checked /><span>제목</span></label>
              <label class="game-check"><input type="checkbox" data-export-include="legend" checked /><span>노선 범례</span></label>
              <label class="game-check"><input type="checkbox" data-export-include="date" checked /><span>날짜</span></label>
              <label class="game-check"><input type="checkbox" data-export-include="water" checked /><span>수계</span></label>
            </div>
            <div class="game-diagram__export-actions">
              <button id="diagramExportCancelButton" class="dg-btn dg-btn--quiet dg-btn--compact" type="button" data-title-close>취소</button>
              <button id="diagramExportShareButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">공유…</button>
              <button id="diagramExportSaveButton" class="dg-btn dg-btn--primary dg-btn--compact" type="button">이미지 저장</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section id="analysisScreen" class="dg-workspace game-workspace game-analysis" hidden aria-labelledby="analysisTitle">
      <header class="dg-workspace__bar">
        <h2 id="analysisTitle" class="dg-workspace__title game-workspace__title">운영 분석</h2>
        <span id="analysisUpdatedAt" class="game-workspace__sub">게임 1일차</span>
        <span class="game-workspace__clock" data-workspace-clock></span>
        <button id="refreshAnalysisButton" class="dg-icon-btn" type="button" aria-label="분석 데이터 새로고침"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><path d="M16 10 A6 6 0 1 1 13.5 5.2 M16 3 V6.5 H12.5"/></svg></button>
        <button id="closeAnalysisButton" class="dg-icon-btn" type="button" aria-label="운영 분석 닫고 지도로"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button>
      </header>
      <div class="dg-workspace__body game-news__body">
        <aside class="game-news__aside game-analysis__aside">
          <div class="game-analysis__health">
            <span class="dg-panel__section-label">종합 운영 건전성</span>
            <span class="game-analysis__score"><strong id="analysisHealthScore">100</strong><small>/ 100</small></span>
            <span id="analysisHealthLabel" class="game-analysis__health-label">안정적</span>
          </div>
          <div class="dg-row"><span class="dg-row__label"><b class="game-analysis__mark" data-severity="critical" aria-hidden="true">!</b> 긴급</span><strong id="analysisCriticalCount" class="dg-row__value">0</strong></div>
          <div class="dg-row"><span class="dg-row__label"><b class="game-analysis__mark" data-severity="warning" aria-hidden="true">△</b> 주의</span><strong id="analysisWarningCount" class="dg-row__value">0</strong></div>
          <div class="dg-row"><span class="dg-row__label"><b class="game-analysis__mark" data-severity="info" aria-hidden="true">i</b> 참고</span><strong id="analysisInfoCount" class="dg-row__value">0</strong></div>
          <label class="dg-field"><span class="dg-field__label">보기</span><select id="analysisFilter" class="dg-input">
            <option value="active">현재 제안</option>
            <option value="later">나중에 보기</option>
            <option value="all">전체</option>
          </select></label>
          <p class="game-inspector__note">분석은 조언만 제공합니다. 자금 사용과 노선 변경은 직접 실행할 때만 반영됩니다.</p>
        </aside>
        <div class="game-analysis__report">
          <section class="game-analysis__section" data-analysis-urgent>
            <h3 class="dg-panel__section-label">우선 대응 <span id="analysisUrgentLabel" class="game-inspector__section-meta"></span></h3>
            <div id="analysisUrgentList"></div>
          </section>
          <section class="game-analysis__section">
            <h3 class="dg-panel__section-label">운영 제안 <span class="game-inspector__section-meta">운영 지표 기준 자동 정렬</span></h3>
            <div id="analysisReportList"></div>
          </section>
          <p id="analysisEmptyState" class="game-news__empty" hidden><strong>✓ 현재 운영 상태가 안정적입니다</strong><span class="game-inspector__note">새로운 추세가 발견되면 이곳에 운영 제안을 표시합니다.</span></p>
        </div>
      </div>
    </section>


    <!-- 선택 객체 inspector: 오른쪽 아래, 지도와 함께 쓰는 비모달 표면 (MOBILE_UX §7.1, §8) -->
    <aside id="stationManagerDialog" class="dg-hud dg-panel game-inspector" hidden aria-labelledby="stationManagerTitle">
      <header class="dg-panel__header">
        <svg class="dg-panel__icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><circle cx="10" cy="10" r="6"/><circle cx="10" cy="10" r="2" fill="currentColor"/></svg>
        <h2 id="stationManagerTitle" class="dg-panel__title">역</h2>
        <div class="dg-panel__header-end"><button id="closeStationManagerButton" class="dg-icon-btn" type="button" aria-label="역 정보 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
      </header>
      <div id="stationManagerContent" class="game-inspector__content"></div>
    </aside>

    <aside id="depotManagerDialog" class="dg-hud dg-panel game-inspector" hidden aria-labelledby="depotManagerTitle">
      <header class="dg-panel__header">
        <svg class="dg-panel__icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="miter" aria-hidden="true"><path d="M3 17 V8 L10 3 L17 8 V17 Z M7 17 V11 H13 V17"/></svg>
        <h2 id="depotManagerTitle" class="dg-panel__title">차량기지</h2>
        <div class="dg-panel__header-end"><button id="closeDepotManagerButton" class="dg-icon-btn" type="button" aria-label="차량기지 정보 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
      </header>
      <div id="depotManagerContent" class="game-inspector__content"></div>
    </aside>

    <!-- 열차 정보: 지도에서 열차를 누르면 오른쪽 아래 inspector 자리에 연다 -->
    <aside id="trainInfoCard" class="dg-hud dg-panel game-inspector" hidden aria-labelledby="trainInfoTitle">
      <header class="dg-panel__header">
        <span id="trainInfoSwatch" class="game-color-swatch" aria-hidden="true"></span>
        <h2 id="trainInfoTitle" class="dg-panel__title">열차</h2>
        <div class="dg-panel__header-end"><button id="closeTrainInfoButton" class="dg-icon-btn" type="button" aria-label="열차 정보 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
      </header>
      <div id="trainInfoContent" class="game-inspector__content"></div>
    </aside>

    <section id="statisticsScreen" class="dg-workspace game-workspace game-stats" hidden aria-labelledby="statisticsNetworkTitle">
      <header class="dg-workspace__bar">
        <h2 id="statisticsNetworkTitle" class="dg-workspace__title game-workspace__title">서울 철도망</h2>
        <span id="statisticsCityLabel" class="game-workspace__sub">서울</span>
        <span class="game-workspace__clock" data-workspace-clock></span>
        <button id="closeStatisticsButton" class="dg-icon-btn" type="button" aria-label="운영 현황 닫고 지도로"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button>
      </header>
      <nav class="game-workspace__tabs" aria-label="통계 범위"><div class="dg-seg">
        <button class="dg-seg__item" type="button" data-statistics-tab="overview" aria-pressed="true">전체 현황</button>
        <button class="dg-seg__item" type="button" data-statistics-tab="routes" aria-pressed="false">노선</button>
        <button class="dg-seg__item" type="button" data-statistics-tab="stations" aria-pressed="false">역</button>
        <button class="dg-seg__item" type="button" data-statistics-tab="city" aria-pressed="false">도시</button>
      </div></nav>
      <div class="dg-workspace__body">
        <div id="statisticsContent"></div>
        <details class="game-fold game-stats__identity">
          <summary class="game-fold__summary"><span class="dg-panel__section-label">철도망 제목</span></summary>
          <p id="statisticsSaveMeta" class="game-inspector__note">샌드박스 · 보통 · 플레이 0분</p>
          <div class="game-stats__title-editor">
            <label class="dg-field"><span class="dg-field__label">철도망 제목</span><input id="networkTitleInput" class="dg-input" maxlength="40" placeholder="비우면 도시 이름 사용" autocomplete="off" enterkeyhint="done" /></label>
            <button id="saveNetworkTitleButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">제목 저장</button>
          </div>
        </details>
      </div>
    </section>

    <section id="newsScreen" class="dg-workspace game-workspace game-news" hidden aria-labelledby="newsTitle">
      <header class="dg-workspace__bar">
        <h2 id="newsTitle" class="dg-workspace__title">도시 뉴스</h2>
        <span class="game-workspace__clock" data-workspace-clock></span>
        <button id="closeNewsButton" class="dg-icon-btn" type="button" aria-label="뉴스 닫고 지도로"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button>
      </header>
      <div class="dg-workspace__body game-news__body">
        <aside class="game-news__aside">
          <div class="dg-row"><span class="dg-row__label">진행 중</span><strong id="activeNewsCount" class="dg-row__value dg-row__value--metric">0</strong></div>
          <div class="dg-row"><span class="dg-row__label">수요 기회</span><strong id="opportunityNewsCount" class="dg-row__value">0</strong></div>
          <div class="dg-row"><span class="dg-row__label">비용·운영 변화</span><strong id="changeNewsCount" class="dg-row__value">0</strong></div>
          <label class="dg-field"><span class="dg-field__label">보기</span><select id="newsFilter" class="dg-input"><option value="active">진행 중</option><option value="all">전체 기록</option></select></label>
          <p class="game-inspector__note">대응 버튼은 준비 화면으로 이동할 뿐, 자금이나 시설을 자동으로 바꾸지 않습니다.</p>
        </aside>
        <div id="newsFeed" class="game-news__feed"></div>
      </div>
    </section>

    <div id="constructionManagerDialog" class="dg-hud dg-scrim game-projects" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="constructionManagerTitle">
        <header class="dg-panel__header">
          <h2 id="constructionManagerTitle" class="dg-panel__title">공사·개통 현황</h2>
          <div class="dg-panel__header-end"><button id="closeConstructionManagerButton" class="dg-icon-btn" type="button" aria-label="공사 목록 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <p class="dg-panel__section game-inspector__note">커리어 모드에서는 공사가 끝난 뒤 개통 조건을 확인합니다. 샌드박스 건설은 즉시 운영됩니다.</p>
          <div id="constructionProjectList"></div>
        </div>
      </section>
    </div>

    <div id="planningDialog" class="dg-hud dg-scrim game-planning" hidden>
      <section class="dg-panel dg-dialog dg-planning" role="dialog" aria-modal="true" aria-labelledby="planningDialogTitle">
        <header class="dg-panel__header">
          <button id="planBackButton" class="dg-btn dg-btn--quiet dg-btn--compact game-planning__back" type="button">‹ 목록</button>
          <span class="dg-mode-mark dg-mode-mark--plan" aria-hidden="true"></span>
          <h2 id="planningDialogTitle" class="dg-panel__title">기획 목록</h2>
          <div class="dg-panel__header-end"><button id="closePlanningButton" class="dg-icon-btn" type="button" aria-label="기획 목록 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="game-planning__layout">
          <aside class="game-planning__list" aria-label="기획 목록">
            <div class="game-planning__tools" role="group" aria-label="기획 추가">
              <button id="newPlanButton" class="dg-btn dg-btn--quiet dg-btn--compact" type="button">＋ 기획안</button>
              <button id="newPlanGroupButton" class="dg-btn dg-btn--quiet dg-btn--compact" type="button">＋ 큰 기획</button>
            </div>
            <div id="planComparisonList" class="game-planning__tree"></div>
          </aside>
          <div class="game-planning__detail">
            <div id="planDetail" class="game-planning__detail-body"></div>
            <div id="planMoreMenu" class="game-plan-menu game-plan-menu--more" role="group" aria-label="기획안 설정" hidden>
              <label class="dg-field"><span class="dg-field__label">기획안 이름</span><input id="planNameInput" class="dg-input" maxlength="32" autocomplete="off" enterkeyhint="done" /></label>
              <div class="game-save-editor__pair">
                <label class="dg-field"><span class="dg-field__label">검토 상태</span><select id="planStatusSelect" class="dg-input">
                  <option value="draft">초안</option><option value="review">검토 중</option>
                  <option value="insufficient">자금 부족</option><option value="ready">건설 가능</option>
                  <option value="partial">일부 건설</option><option value="completed">완공</option>
                  <option value="on-hold">보류</option>
                </select></label>
                <label class="dg-field"><span class="dg-field__label">우선순위</span><select id="planPrioritySelect" class="dg-input">
                  <option value="low">낮음</option><option value="normal">보통</option>
                  <option value="high">높음</option><option value="critical">최우선</option>
                </select></label>
              </div>
              <label class="dg-field"><span class="dg-field__label">추진 메모</span><textarea id="planNotesInput" class="dg-input game-planning__notes" rows="3" maxlength="500" placeholder="건설 목적과 단계별 추진 사항"></textarea></label>
              <div class="game-plan-menu__actions">
                <button id="duplicatePlanButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">복제</button>
                <button id="deletePlanButton" class="dg-btn dg-btn--danger-quiet dg-btn--compact" type="button">삭제…</button>
              </div>
            </div>
            <div id="planMoveMenu" class="game-plan-menu game-plan-menu--move" role="menu" aria-label="큰 기획으로 옮기기" hidden></div>
          </div>
        </div>
      </section>
    </div>

<div id="planConversionDialog" class="dg-hud dg-scrim game-conversion" hidden>
      <section class="dg-panel dg-panel--hazard dg-dialog" role="dialog" aria-modal="true" aria-labelledby="planConversionTitle">
        <header class="dg-panel__header">
          <h2 id="planConversionTitle" class="dg-panel__title">기획안 건설 전환</h2>
          <div class="dg-panel__header-end"><button id="closePlanConversionButton" class="dg-icon-btn" type="button" aria-label="건설 전환 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <section class="dg-panel__section">
            <p id="planConversionPlanName" class="game-conversion__plan">현재 기획안</p>
            <div class="dg-row"><span class="dg-row__label">현재 자금</span><strong id="planConversionCurrentCash" class="dg-row__value">0억</strong></div>
            <p class="game-inspector__note">선택하지 않은 항목은 기획안에 남아 나중에 이어서 건설할 수 있습니다.</p>
          </section>
          <section class="dg-panel__section">
            <h3 class="dg-panel__section-label game-conversion__scope">건설 범위
              <span class="game-conversion__scope-actions">
                <button id="selectAllPlanConversionButton" class="dg-btn dg-btn--quiet dg-btn--compact" type="button">전체 선택</button>
                <button id="clearPlanConversionButton" class="dg-btn dg-btn--quiet dg-btn--compact" type="button">선택 해제</button>
              </span>
            </h3>
            <div id="planConversionItems"></div>
          </section>
          <section id="planConversionSummary" class="dg-panel__section" aria-live="polite"></section>
        </div>
        <div class="dg-panel__actions">
          <button id="cancelPlanConversionButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">취소</button>
          <button id="fundPlanWithLoanButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button" hidden>대출 받기…</button>
          <strong id="planConversionCost" class="game-review__cost dg-panel__actions-push">0억</strong>
          <button id="confirmPlanConversionButton" data-sound="result" class="dg-btn dg-btn--primary" type="button"><span>선택 항목 건설</span></button>
        </div>
      </section>
    </div>

    <div id="routeChoiceDialog" class="dg-hud dg-scrim game-chooser" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="routeChoiceTitle">
        <header class="dg-panel__header"><h2 id="routeChoiceTitle" class="dg-panel__title">여기서 무엇을 선택할까요?</h2><div class="dg-panel__header-end"><button id="closeRouteChoiceButton" class="dg-icon-btn" type="button" aria-label="선택 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div></header>
        <div id="routeChoiceList" class="dg-panel__body game-chooser__list"></div>
      </section>
    </div>

    <!-- 노선 inspector: 오른쪽 아래 (MOBILE_UX §7.1, §7.4) -->
    <aside id="rightLineControlCard" class="dg-hud dg-panel game-inspector game-inspector--tall game-line-inspector" hidden aria-labelledby="selectedLineTitle">
      <header class="dg-panel__header">
        <span id="selectedLineColor" class="game-color-swatch game-line-inspector__swatch" aria-hidden="true"></span>
        <div class="game-line-inspector__title"><h2 id="selectedLineTitle" class="dg-panel__title">노선 선택</h2><p id="selectedLineMeta" class="game-line-inspector__sub">지도를 눌러 노선을 선택하세요</p></div>
        <div class="dg-panel__header-end"><button id="closeLineManagerButton" class="dg-icon-btn" type="button" aria-label="노선 정보 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
      </header>
      <div class="game-line-tabs" role="tablist" aria-label="노선 관리">
        <button id="lineTabOverview" class="game-line-tabs__tab" type="button" role="tab" aria-selected="true" aria-controls="lineTabPanelOverview" data-line-tab="overview">개요</button>
        <button id="lineTabServices" class="game-line-tabs__tab" type="button" role="tab" aria-selected="false" aria-controls="lineTabPanelServices" tabindex="-1" data-line-tab="services">운행 계통 <span id="operatingServiceCount" class="game-line-tabs__count">0</span></button>
        <button id="lineTabSettings" class="game-line-tabs__tab" type="button" role="tab" aria-selected="false" aria-controls="lineTabPanelSettings" tabindex="-1" data-line-tab="settings">노선 설정</button>
      </div>
      <div class="game-inspector__content">
        <section id="lineTabPanelOverview" class="game-line-tabpanel" role="tabpanel" aria-labelledby="lineTabOverview" data-line-tab-panel="overview">
        <div class="dg-panel__body">
          <section id="selectedLineBadgeHeader" class="dg-panel__section">
            <p id="lineManagerTitle" class="dg-panel__section-label">노선 관리</p>
            <div class="dg-row"><span class="dg-row__label">배차 간격</span><span id="headwayReadout" class="dg-row__value">-</span></div>
            <div class="dg-row"><span class="dg-row__label">혼잡</span><span id="crowdingReadout" class="dg-row__value">-</span></div>
            <div class="dg-row"><span class="dg-row__label">평균 대기</span><span id="waitReadout" class="dg-row__value">-</span></div>
            <p id="lineManagerSummary" class="game-inspector__note"></p>
          </section>

        </div>
        </section>

        <section id="lineTabPanelServices" class="game-line-tabpanel" role="tabpanel" aria-labelledby="lineTabServices" data-line-tab-panel="services" hidden>
          <div id="operatingServiceListView" class="game-line-tabpanel__view">
            <div class="dg-panel__body game-svc-body"><div id="operatingServiceList" class="game-svc-list"></div></div>
            <div class="dg-panel__actions game-svc-actions">
              <span id="operatingServiceListHint" class="game-svc-actions__why">계통을 누르면 정차 패턴을 고칩니다.</span>
              <button id="addOperatingServiceButton" class="dg-btn dg-btn--secondary game-svc-actions__add" type="button">＋ 계통 추가</button>
              <button id="openTrainManagerFromLineCardButton" class="dg-btn dg-btn--primary game-svc-actions__main" type="button" disabled>열차 배치</button>
            </div>
          </div>
          <form id="operatingServiceEditor" class="game-svc-editor" hidden>
            <div class="game-svc-editor__head">
              <button id="cancelOperatingServiceButton" class="dg-btn dg-btn--quiet" type="button">‹ 계통</button>
              <span id="operatingServiceEditorMark" class="game-svc-editor__mark"></span>
              <div class="game-svc-editor__title"><strong id="operatingServiceEditorTitle">새 계통</strong><span id="operatingServiceEditorSub" class="game-svc-editor__sub">운행 계통</span></div>
              <button id="operatingServiceMoreButton" class="dg-icon-btn" type="button" aria-label="계통 더보기" aria-expanded="false" aria-controls="operatingServiceMore"><svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4" cy="10" r="1.8"/><circle cx="10" cy="10" r="1.8"/><circle cx="16" cy="10" r="1.8"/></svg></button>
              <button id="closeServiceEditorButton" class="dg-icon-btn" type="button" aria-label="노선 정보 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button>
            </div>
            <div class="dg-panel__body game-svc-editor__body">
              <div class="game-svc-editor__fields">
                <div class="dg-field game-svc-editor__path"><span id="operatingServicePathLabel" class="dg-field__label">운행 경로</span><div id="operatingServicePathChoices" class="dg-seg game-svc-seg" role="radiogroup" aria-labelledby="operatingServicePathLabel"></div></div>
                <div class="dg-field game-svc-editor__preset"><span class="dg-field__label">정차 방식</span>
                  <div class="dg-seg game-svc-seg" role="group" aria-label="정차 프리셋">
                    <button class="dg-seg__item" type="button" data-service-preset="all" aria-pressed="false"><span>전 역</span><small data-preset-count="all"></small></button>
                    <button class="dg-seg__item" type="button" data-service-preset="transfer" aria-pressed="false"><span>환승역</span><small data-preset-count="transfer"></small></button>
                    <button class="dg-seg__item" type="button" data-service-preset="terminal" aria-pressed="false"><span>양 끝역</span><small data-preset-count="terminal"></small></button>
                    <button class="dg-seg__item" type="button" data-service-preset="custom" aria-pressed="false"><span>직접 고름</span></button>
                  </div>
                </div>
                <div id="operatingServiceMore" class="game-svc-editor__more" hidden>
                  <label class="dg-field"><span class="dg-field__label" id="operatingServiceNameLabel">계통 이름</span><input id="operatingServiceNameInput" class="dg-input" maxlength="28" required enterkeyhint="done" /></label>
                  <button id="deleteOperatingServiceButton" class="dg-btn dg-btn--danger-quiet" type="button" hidden>계통 삭제…</button>
                </div>
              </div>
              <div class="game-svc-editor__pattern">
                <div class="game-svc-sec"><span>정차 패턴 · 역을 눌러 정차/통과</span><span class="game-svc-legend"><span><i class="game-svc-legend__stop" aria-hidden="true"></i>정차</span><span><i class="game-svc-legend__pass" aria-hidden="true"></i>통과</span></span></div>
                <div id="operatingServiceStopList" class="game-stop-list"></div>
              </div>
              <div id="operatingServiceSummary" class="game-svc-summary" aria-live="polite"></div>
            </div>
            <div class="dg-panel__actions game-svc-actions">
              <span id="operatingServiceEditorWhy" class="game-svc-actions__why"></span>
              <button id="editOperatingServiceStopsOnMapButton" class="dg-btn dg-btn--secondary" type="button" aria-pressed="false">지도에서 고르기</button>
              <button id="saveOperatingServiceButton" class="dg-btn dg-btn--primary game-svc-actions__main" type="submit">계통 저장</button>
            </div>
          </form>
        </section>

        <section id="lineTabPanelSettings" class="game-line-tabpanel" role="tabpanel" aria-labelledby="lineTabSettings" data-line-tab-panel="settings" hidden>
          <div class="dg-panel__body">
          <div class="dg-panel__section">
            <div class="game-fold__fields">
              <label class="dg-field"><span class="dg-field__label">노선 이름</span><input id="lineNameInput" class="dg-input" maxlength="28" enterkeyhint="done" /></label>
              <div class="dg-field game-color-field" data-color-input="lineColorInput">
                <span class="dg-field__label">노선 색</span>
                <input id="lineColorInput" type="color" tabindex="-1" aria-hidden="true" hidden />
                <button type="button" class="dg-btn dg-btn--secondary dg-btn--compact game-color-trigger" data-open-color-picker="lineColorInput"><span class="game-color-swatch" aria-hidden="true"></span><span data-color-value>#000000</span><span class="game-color-trigger__action" aria-hidden="true">›</span><span class="dg-sr-only">색 바꾸기</span></button>
              </div>
              <label class="dg-field"><span class="dg-field__label">공개 상태</span><select id="lineVisibilitySelect" class="dg-input"><option value="public">공개 노선</option><option value="planning">계획 노선</option></select></label>
              <div class="dg-field"><label class="dg-field__label" for="lineFareInput">기본 요금 (원)</label>
                <span class="game-inspector__inline"><input id="lineFareInput" class="dg-input" type="number" min="900" max="4200" step="50" value="1450" /><button id="lineAutoFareButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">자동 요금</button></span>
              </div>
              <label class="game-check"><input id="operationPausedToggle" type="checkbox" /><span>운행 일시중지</span></label>
              <span class="dg-hook" hidden><input id="localServiceToggle" type="checkbox" /><input id="expressServiceToggle" type="checkbox" /></span>
            </div>
          </div>
          </div>
          <div class="dg-panel__actions">
            <button id="deleteLineManagerButton" class="dg-btn dg-btn--danger-quiet dg-btn--compact" type="button">노선·역 철거…</button>
            <button id="saveLineManagerButton" class="dg-btn dg-btn--primary dg-panel__actions-push" type="button">변경 저장</button>
          </div>
        </section>
      </div>
    </aside>

    <div id="trainManagerDialog" class="dg-hud dg-scrim game-train" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="trainManagerTitle">
        <header class="dg-panel__header">
          <h2 id="trainManagerTitle" class="dg-panel__title">열차 운행·편성</h2>
          <div class="dg-panel__header-end"><button id="closeTrainManagerButton" class="dg-icon-btn" type="button" aria-label="열차 편성 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div id="trainManagerContent" class="game-inspector__content"></div>
      </section>
    </div>

    <!-- 확인 대화상자: 대상·영향을 보이고 결과를 버튼에 쓴다 (DESIGN_SYSTEM §12 Dialogs) -->
    <div id="decisionDialog" class="dg-hud dg-scrim game-decision" hidden>
      <section class="dg-panel dg-dialog" role="alertdialog" aria-modal="true" aria-labelledby="decisionTitle" aria-describedby="decisionMessage decisionWarning">
        <header class="dg-panel__header">
          <h2 id="decisionTitle" class="dg-panel__title"><span id="decisionKicker">작업 확인</span></h2>
          <div class="dg-panel__header-end"><button id="closeDecisionButton" class="dg-icon-btn" type="button" aria-label="확인 창 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <div class="dg-panel__section game-decision__body">
            <p id="decisionMessage" class="game-decision__message"></p>
            <div id="decisionWarning" class="dg-notice game-decision__warning" hidden></div>
          </div>
        </div>
        <div class="dg-panel__actions">
          <button id="decisionCancelButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">취소</button>
          <button id="decisionSaveDraftButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button" hidden>임시 저장 후 변경</button>
          <button id="decisionConfirmButton" class="dg-btn dg-btn--primary dg-panel__actions-push game-decision__confirm" type="button">확인</button>
        </div>
      </section>
    </div>

    <div id="saveEditorDialog" class="dg-hud dg-scrim game-save-editor" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="saveEditorTitle">
        <header class="dg-panel__header">
          <h2 id="saveEditorTitle" class="dg-panel__title">세이브 수정</h2>
          <div class="dg-panel__header-end"><button id="closeSaveEditorButton" class="dg-icon-btn" type="button" aria-label="세이브 수정 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <form id="saveEditorForm" class="game-save-editor__form">
          <div class="dg-panel__body">
            <section class="dg-panel__section game-side-panel__fields">
              <label class="dg-field"><span class="dg-field__label">세이브 이름</span><input id="saveEditorNameInput" class="dg-input" maxlength="20" required autocomplete="off" /></label>
              <div class="game-save-editor__pair">
                <label class="dg-field"><span class="dg-field__label">게임 모드</span><select id="saveEditorModeSelect" class="dg-input"><option value="sandbox">샌드박스</option><option value="career">커리어</option></select></label>
                <label class="dg-field"><span class="dg-field__label">난이도</span><select id="saveEditorDifficultySelect" class="dg-input"><option value="easy">쉬움</option><option value="normal">보통</option><option value="hard">어려움</option></select></label>
              </div>
              <label class="dg-field"><span class="dg-field__label">철도망 제목</span><input id="saveEditorNetworkTitleInput" class="dg-input" maxlength="40" placeholder="비우면 도시 이름 사용" autocomplete="off" /></label>
              <div class="dg-row"><span class="dg-row__label">운영 도시</span><strong id="saveEditorCityReadout" class="dg-row__value">서울</strong></div>
              <p class="game-inspector__note">기존 노선 좌표와 수요 데이터를 보호하기 위해 도시는 바꿀 수 없습니다.</p>
              <div id="saveEditorError" class="dg-notice dg-notice--danger" role="alert" hidden></div>
            </section>
          </div>
          <div class="dg-panel__actions">
            <button id="cancelSaveEditorButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">취소</button>
            <button id="submitSaveEditorButton" class="dg-btn dg-btn--primary dg-panel__actions-push" type="submit">변경 저장</button>
          </div>
        </form>
      </section>
    </div>

    <div id="mergeDialog" class="dg-hud dg-scrim game-connection" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="mergeTitle" aria-describedby="mergeDescription">
        <header class="dg-panel__header">
          <h2 id="mergeTitle" class="dg-panel__title">노선 연결</h2>
          <div class="dg-panel__header-end"><button id="closeMergeButton" class="dg-icon-btn" type="button" aria-label="노선 연결 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <section class="dg-panel__section" aria-labelledby="connectionTargetsTitle">
            <h3 id="connectionTargetsTitle" class="dg-panel__section-label">연결 대상</h3>
            <p id="mergeDescription" class="game-inspector__note"></p>
            <div id="mergeConnectionSummary"></div>
          </section>
          <section class="dg-panel__section" aria-labelledby="connectionMethodTitle">
            <h3 id="connectionMethodTitle" class="dg-panel__section-label">처리 방식<span class="game-inspector__section-meta">가능한 방식만 표시</span></h3>
            <fieldset id="mergeChoiceList" class="game-choice-list"><legend class="dg-sr-only">연결 방식 선택</legend></fieldset>
          </section>
          <section id="mergeLegacyFields" class="dg-panel__section game-save-editor__pair">
            <label class="dg-field"><span class="dg-field__label">병합 후 이름</span><select id="mergeNameSelect" class="dg-input"></select></label>
            <label class="dg-field"><span class="dg-field__label">병합 후 색</span><select id="mergeColorSelect" class="dg-input"></select></label>
          </section>
          <p class="game-inspector__note game-connection__safety">✓ 확정하기 전에는 노선과 비용이 바뀌지 않습니다.</p>
        </div>
        <div class="dg-panel__actions">
          <button id="cancelMergeButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">취소</button>
          <button id="redesignMergeButton" class="dg-btn dg-btn--quiet dg-btn--compact" type="button">지점 다시 선택</button>
          <button id="confirmMergeButton" class="dg-btn dg-btn--primary dg-panel__actions-push" type="button">연결 확정</button>
        </div>
      </section>
    </div>

    <div id="inGameMenuDialog" class="dg-hud dg-scrim game-menu" hidden>
      <section class="dg-panel dg-dialog" role="dialog" aria-modal="true" aria-labelledby="ingameMenuTitle">
        <header class="dg-panel__header">
          <h2 id="ingameMenuTitle" class="dg-panel__title">메뉴</h2>
          <div class="dg-panel__header-end"><button id="closeInGameMenuButton" class="dg-icon-btn" type="button" aria-label="메뉴 닫기"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15"/></svg></button></div>
        </header>
        <div class="dg-panel__body">
          <section class="dg-panel__section game-menu__save">
            <div class="dg-seg game-menu__tabs" role="group" aria-label="저장과 불러오기">
              <button id="menuSaveTabButton" class="dg-seg__item" type="button" aria-pressed="true">저장</button>
              <button id="menuLoadTabButton" class="dg-seg__item" type="button" aria-pressed="false">불러오기</button>
            </div>
            <div id="menuSaveTabContent" class="game-menu__pane">
              <p id="menuSaveStatusReadout" class="game-inspector__note">현재 슬롯에 진행 상황을 저장합니다</p>
              <button id="menuQuickSaveButton" class="dg-btn dg-btn--primary" type="button">지금 저장</button>
            </div>
            <div id="menuLoadTabContent" class="game-menu__pane" hidden>
              <p class="game-inspector__note">불러올 슬롯을 고르세요. 이름과 마지막 저장 시각을 확인하세요.</p>
              <div id="menuSlotList" class="game-route-list"></div>
            </div>
          </section>
          <section class="dg-panel__section game-menu__links">
            <button id="menuOpenHelpButton" class="dg-tool" type="button"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" aria-hidden="true"><rect x="2.5" y="2.5" width="15" height="15"/><path d="M7.5 7.5 A2.5 2.5 0 1 1 10 10 V11.5 M10 14 V14.5"/></svg><span>도움말 · 튜토리얼</span></button>
            <button id="menuOpenSettingsButton" class="dg-tool" type="button" aria-haspopup="dialog"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.08-.03a1.7 1.7 0 0 0-1.87.34l-.06.06h-3.4l-.03-.08a1.7 1.7 0 0 0-1.29-1.1 1.7 1.7 0 0 0-.58 0 1.7 1.7 0 0 0-1.3 1.1l-.02.08H6.07l-.06-.06a1.7 1.7 0 0 0-1.88-.34l-.07.03-1.7-2.94.06-.06A1.7 1.7 0 0 0 2.76 15l-.03-.08v-3.4l.08-.03a1.7 1.7 0 0 0 1.1-1.29 1.7 1.7 0 0 0 0-.58 1.7 1.7 0 0 0-1.1-1.3l-.08-.02V4.9l.06-.06a1.7 1.7 0 0 0 .34-1.88l-.03-.07 2.94-1.7.06.06a1.7 1.7 0 0 0 1.88.34l.08-.03h3.4l.03.08a1.7 1.7 0 0 0 1.29 1.1 1.7 1.7 0 0 0 .58 0 1.7 1.7 0 0 0 1.3-1.1l.02-.08h3.4l.06.06a1.7 1.7 0 0 0 1.88.34l.07-.03 1.7 2.94-.06.06A1.7 1.7 0 0 0 21.24 7l.03.08v3.4l-.08.03a1.7 1.7 0 0 0-1.1 1.29 1.7 1.7 0 0 0 0 .58 1.7 1.7 0 0 0 1.1 1.3l.08.02v1.3Z"/></svg><span>환경 설정</span></button>
          </section>
        </div>
        <div class="dg-panel__actions">
          <button id="menuReturnTitleButton" class="dg-btn dg-btn--secondary dg-btn--compact" type="button">메인 화면으로</button>
          <button id="menuResumeGameButton" class="dg-btn dg-btn--primary dg-panel__actions-push" type="button">게임 계속하기</button>
        </div>
      </section>
    </div>
  </main>
`;
}
