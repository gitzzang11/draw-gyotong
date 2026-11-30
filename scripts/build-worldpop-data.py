"""Extract WorldPop 2020 population grids.

Two outputs:
  src/data/worldPopKorea2020.ts   100 m grids for the four start cities (dense, used for density within the city)
  src/data/worldPopNational2020.ts  1 km national grid (South Korea), lazily imported, used for demand
                                 in every 시·군 the city grids do not cover

Run with --national to rebuild only the national grid (the city grids are only refetched otherwise).

Source: WorldPop Total Population 100m ImageServer, CC BY 4.0.
https://worldpop.arcgis.com/arcgis/rest/services/WorldPop_Total_Population_100m/ImageServer
"""

import base64
import sys
from io import BytesIO
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

from PIL import Image


CITIES = {
    # Keep these extraction bounds in sync with cityConfigs[*].mapBounds in src/main.ts.
    "seoul": {"south": 37.38, "west": 126.65, "north": 37.76, "east": 127.3},
    "busan": {"south": 34.98, "west": 128.72, "north": 35.42, "east": 129.35},
    "daejeon": {"south": 36.17, "west": 127.2, "north": 36.55, "east": 127.62},
    "gwangju": {"south": 35.02, "west": 126.62, "north": 35.32, "east": 127.1},
}
# 남한 전체를 덮는 범위. 제주·울릉·백령도까지 포함한다.
NATIONAL = {"south": 33.0, "west": 124.2, "north": 38.7, "east": 132.2}
CELL_SIZE = 1 / 1200  # 3 arc-seconds, approximately 100 m at the equator.
# 전국 격자 칸 한 변. 100 m 칸 10개를 합쳐 1 km 칸으로 만든다. 역의 수요 집수 반경(1.2 km) 안에
# 어떤 역이든 인구 칸이 들어오도록 3 km 묶음 대신 1 km를 쓴다.
NATIONAL_CELL_SIZE = 1 / 120
NATIONAL_SOURCE_CELL_SIZE = 1 / 1200
# ImageServer가 한 번에 돌려주는 최대 픽셀 수. 이보다 큰 범위는 여러 장으로 나눠 받는다.
TILE_CELLS = 320
OUTPUT = Path("src/data/worldPopKorea2020.ts")
NATIONAL_OUTPUT = Path("src/data/worldPopNational2020.ts")
REGION_CHUNKS = Path("src/data/regions")


def fetch_grid(bounds, service, cell_size, tile_cells=None):
    """범위를 한 장(또는 여러 장)으로 받아 [행][열] 값 배열을 돌려준다.

    ImageServer는 한 번에 TILE_CELLS 픽셀까지만 주므로 그보다 큰 범위는 나눠 받는다.
    """
    south, west = bounds["south"], bounds["west"]
    north, east = bounds["north"], bounds["east"]
    columns = round((east - west) / cell_size)
    rows = round((north - south) / cell_size)
    if tile_cells is None or max(columns, rows) <= tile_cells:
        return north, west, columns, rows, fetch_tile(north, west, columns, rows, service, cell_size)
    row_tiles = -(-rows // tile_cells)
    column_tiles = -(-columns // tile_cells)
    tile_rows = -(-rows // row_tiles)
    tile_columns = -(-columns // column_tiles)
    grid = []
    for row_tile in range(row_tiles):
        top = north - row_tile * tile_rows * cell_size
        rows_here = min(tile_rows, rows - row_tile * tile_rows)
        line = []
        for column_tile in range(column_tiles):
            left = west + column_tile * tile_columns * cell_size
            columns_here = min(tile_columns, columns - column_tile * tile_columns)
            line.append((columns_here, fetch_tile(top, left, columns_here, rows_here, service, cell_size)))
        grid.append((rows_here, line))
    values = []
    for rows_here, line in grid:
        for inner_row in range(rows_here):
            for columns_here, tile in line:
                base = inner_row * columns_here
                values.extend(tile[base:base + columns_here])
    return north, west, columns, rows, values


def fetch_tile(north, west, columns, rows, service, cell_size):
    south = north - rows * cell_size
    east = west + columns * cell_size
    query = urlencode({
        "bbox": f"{west},{south},{east},{north}",
        "bboxSR": "4326",
        "size": f"{columns},{rows}",
        "imageSR": "4326",
        "time": "1577836800000",
        "format": "tiff",
        "pixelType": "F32",
        "interpolation": "RSP_NearestNeighbor",
        "f": "image",
    })
    endpoint = f"https://worldpop.arcgis.com/arcgis/rest/services/{service}/ImageServer/exportImage"
    with urlopen(f"{endpoint}?{query}", timeout=600) as response:
        image = Image.open(BytesIO(response.read()))
        # 1e30을 넘는 값은 ImageServer가 채워 넣는 nodata 표식(3.4e38)이다. 인구 0이 아니라 "자료 없음"이다.
        pixels = list(image.getdata())
    if image.width != columns or image.height != rows:
        raise SystemExit(f"ImageServer가 {columns}x{rows} 대신 {image.width}x{image.height}를 돌려줬습니다.")
    return [0.0 if value >= 1e30 else max(0.0, float(value)) for value in pixels]


def encode(values):
    import array

    rounded = [max(0, min(65535, round(value))) for value in values]
    return base64.b64encode(array.array("H", rounded).tobytes()).decode("ascii")


def write_lines(lines, encoded):
    lines.extend(f'    "{encoded[index:index + 120]}",' for index in range(0, len(encoded), 120))


def main():
    if "--national" not in sys.argv:
        build_city_grids()
    build_national_grid()


def build_city_grids():
    grids = {}
    for city, bounds in CITIES.items():
        north, west, columns, rows, values = fetch_grid(bounds, "WorldPop_Total_Population_100m", CELL_SIZE)
        grids[city] = (north, west, columns, rows, values)
    lines = [
        "// Generated by scripts/build-worldpop-data.py. Do not edit manually.",
        "// Source: WorldPop 2020 South Korea 100 m population counts (CC BY 4.0).",
        "export type PopulationCityId = \"seoul\" | \"busan\" | \"daejeon\" | \"gwangju\";",
        "export type PopulationGrid = { north: number; west: number; columns: number; rows: number; values: string };",
        "export const worldPopKorea2020: Record<PopulationCityId, PopulationGrid> = {",
    ]
    for city, (north, west, columns, rows, values) in grids.items():
        lines.append(f"  {city}: {{ north: {north}, west: {west}, columns: {columns}, rows: {rows}, values: [")
        write_lines(lines, encode(values))
        lines.append('  ].join("") },')
    lines.extend(["};", ""])
    OUTPUT.write_text("\n".join(lines), encoding="utf-8")
    print(", ".join(f"{city}: {grid[2]}x{grid[3]} cells" for city, grid in grids.items()))


def build_national_grid():
    """100 m 격자를 10칸씩 합쳐 1 km 전국 격자를 만든다.

    자료가 없는 칸(nodata)은 0으로 둔다. 이웃 값으로 채우면 없던 인구를 만들어 내기 때문이다
    (예전 방식은 울릉군을 실제의 12.8배, 54.15M명으로 부풀렸다). 남한 지역 경계 밖도 0으로 지운다.
    자료가 정말 비어 있는 곳은 다른 자료를 쓰는 문제이고, 이 스크립트는 보간하지 않는다.
    """
    north, west, columns, rows, values = fetch_grid(
        NATIONAL, "WorldPop_Total_Population_100m", NATIONAL_SOURCE_CELL_SIZE, TILE_CELLS * 10)
    grouped_columns = columns // 10
    grouped_rows = rows // 10
    grouped = []
    for row in range(grouped_rows):
        for column in range(grouped_columns):
            total = 0.0
            for inner_row in range(10):
                base = (row * 10 + inner_row) * columns + column * 10
                total += sum(values[base:base + 10])
            grouped.append(round(total))
    grouped = mask_to_south_korea(grouped, grouped_columns, grouped_rows, north, west)
    report_region_totals(grouped, grouped_columns, grouped_rows, north, west)

    national_lines = [
        "// Generated by scripts/build-worldpop-data.py. Do not edit manually.",
        "// Source: WorldPop 2020 South Korea 100 m population counts aggregated to 1 km cells, "
        "masked to South Korean administrative regions (CC BY 4.0).",
        "// 도시 그리드(worldPopKorea2020) 밖 시·군의 수요를 잡는 데 쓴다. 필요할 때만 동적으로 불러온다.",
        "// 자료가 없는 칸은 채우지 않고 0으로 둔다(없던 인구를 만들지 않는다).",
        "import type { PopulationGrid } from \"./worldPopKorea2020.ts\";",
        "",
        "/** 칸 한 변의 크기(도). 위도·경도 모두 같은 각도 간격이다. */",
        "export const NATIONAL_CELL_DEG = 1 / 120;",
        "",
        "/** 칸 하나에 담긴 인구(명). */",
        "export const WORLD_POP_COUNT_SCALE = 1;",
        "",
        "/** 0이 아닌 칸만 행 단위로 이어 붙인 값. 행마다 [시작 열, 칸 수, 값...]을 varint로 담는다. */",
        "export const worldPopNational2020: PopulationGrid = { "
        f"north: {north}, west: {west}, columns: {grouped_columns}, rows: {grouped_rows}, values: [",
    ]
    write_lines(national_lines, encode_runs(grouped, grouped_columns, grouped_rows))
    national_lines.extend(["  ].join(\"\") };", ""])
    NATIONAL_OUTPUT.write_text("\n".join(national_lines), encoding="utf-8")
    print(f"national: {grouped_columns}x{grouped_rows} cells, total {sum(grouped)}, max {max(grouped)}")


def region_geometry():
    """지역 조각 파일의 경계 고리와 행안부 인구. 조각 좌표는 [위도, 경도, ...] 평평한 배열이다."""
    import json
    import re

    rings = {}
    names = {}
    for path in sorted(REGION_CHUNKS.glob("chunk-*.ts")):
        text = path.read_text(encoding="utf-8")
        body = text[text.index("export default ") + len("export default "):].strip().rstrip(";")
        for region_id, region_rings in json.loads(body).items():
            rings[region_id] = [[(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)] for flat in region_rings]
    if not rings:
        raise SystemExit("남한 지역 경계를 찾지 못해 인구 격자를 자를 수 없습니다. build-regions.mjs를 먼저 실행하세요.")
    index_text = (REGION_CHUNKS / "index.ts").read_text(encoding="utf-8")
    entries = re.findall(
        r'"([^"]+)":\{"id":"[^"]*","name":"([^"]*)","province":"\w+","population":(\d+)', index_text)
    populations = {region_id: int(population) for region_id, _, population in entries}
    names = {region_id: name for region_id, name, _ in entries}
    return rings, populations, names


def mask_to_south_korea(values, columns, rows, north, west):
    """게임 지역(남한 시·군) 경계 안에 드는 칸만 남긴다.

    칸 중심이 어느 지역 고리 안에 있으면 남한으로 보고, 아니면 0으로 지운다(북한·일본·바다).
    """
    rings, _, _ = region_geometry()
    shapes = [(ring, ring_box(ring)) for region_rings in rings.values() for ring in region_rings]
    cell = NATIONAL_CELL_SIZE
    masked = []
    for row in range(rows):
        latitude = north - (row + 0.5) * cell
        for column in range(columns):
            longitude = west + (column + 0.5) * cell
            inside = any(
                box[0] <= latitude <= box[1] and box[2] <= longitude <= box[3] and point_in_ring(ring, latitude, longitude)
                for ring, box in shapes
            )
            masked.append(values[row * columns + column] if inside else 0)
    return masked


def ring_box(ring):
    latitudes = [point[0] for point in ring]
    longitudes = [point[1] for point in ring]
    return min(latitudes), max(latitudes), min(longitudes), max(longitudes)


def report_region_totals(values, columns, rows, north, west):
    """지역별 격자 인구 합을 행안부 인구와 비교해 배율 분포를 출력한다.

    WorldPop은 2020년, 행안부는 2026년 10월 값이라 지역마다 차이가 있다. 여기서 보는 것은
    보간으로 없던 인구를 만들지 않았는지다(예전 보간은 울릉군 12.8배, 전국 54.15M).
    """
    rings, populations, names = region_geometry()
    cell = NATIONAL_CELL_SIZE
    ratios = []
    for region_id, region_rings in rings.items():
        population = populations.get(region_id, 0)
        if population <= 0:
            continue
        total = 0
        for ring in region_rings:
            box = ring_box(ring)
            for row in range(max(0, int((north - box[1]) / cell)), min(rows - 1, int((north - box[0]) / cell) + 1)):
                latitude = north - (row + 0.5) * cell
                for column in range(max(0, int((box[2] - west) / cell)), min(columns - 1, int((box[3] - west) / cell) + 1)):
                    longitude = west + (column + 0.5) * cell
                    if point_in_ring(ring, latitude, longitude):
                        total += values[row * columns + column]
        ratios.append((total / population, region_id))
    if not ratios:
        return
    ordered = sorted(ratio for ratio, _ in ratios)
    within = sum(1 for ratio in ordered if abs(ratio - 1) <= REGION_TOTAL_TOLERANCE)
    print(f"region totals vs 행안부: n={len(ordered)}, median {quantile(ordered, 0.5):.3f}, "
          f"p10 {quantile(ordered, 0.1):.3f}, p90 {quantile(ordered, 0.9):.3f}, "
          f"min {ordered[0]:.3f}, max {ordered[-1]:.3f}, "
          f"within ±{int(REGION_TOTAL_TOLERANCE * 100)}% {within}/{len(ordered)}")
    outliers = sorted(ratios, key=lambda item: -abs(item[0] - 1))[:8]
    print("  largest deviations:", ", ".join(f"{names.get(region_id, region_id)} {ratio:.2f}x" for ratio, region_id in outliers))


def quantile(ordered, fraction):
    return ordered[min(len(ordered) - 1, int(len(ordered) * fraction))]


def point_in_ring(ring, latitude, longitude):
    inside = False
    previous = ring[-1]
    for current in ring:
        if (current[1] > longitude) != (previous[1] > longitude):
            intersect = (previous[0] - current[0]) * (longitude - current[1]) / (previous[1] - current[1]) + current[0]
            if latitude < intersect:
                inside = not inside
        previous = current
    return inside


# 칸 인구를 32비트 정수로 담는다. 16비트(65,535명)로는 큰 칸이 넘치고, 4명 단위로 줄여 담으면 자료가 뭉개진다.
REGION_TOTAL_TOLERANCE = 0.25


def encode_runs(values, columns, rows):
    """행마다 0이 아닌 칸만 [시작 열, 칸 수, 값...]으로 담는다. 행 앞에는 그 행의 바이트 수를 붙인다.

    1 km 격자는 4분의 3이 빈 칸(바다·자료 없음)이라, 값을 전부 늘어놓는 것보다 훨씬 작다.
    """
    encoded = bytearray()
    for row in range(rows):
        line = bytearray()
        columns_with_value = [column for column in range(columns) if values[row * columns + column] > 0]
        index = 0
        while index < len(columns_with_value):
            start = columns_with_value[index]
            end = start
            while index + 1 < len(columns_with_value) and columns_with_value[index + 1] == columns_with_value[index] + 1:
                index += 1
                end = columns_with_value[index]
            index += 1
            write_varint(line, start)
            write_varint(line, end - start + 1)
            for column in range(start, end + 1):
                write_varint(line, int(values[row * columns + column]))
        write_varint(encoded, len(line))
        encoded.extend(line)
    return base64.b64encode(bytes(encoded)).decode("ascii")


def write_varint(buffer, value):
    while value >= 0x80:
        buffer.append((value & 0x7F) | 0x80)
        value >>= 7
    buffer.append(value)


if __name__ == "__main__":
    main()
