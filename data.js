/* 골목예보 시연 데이터 — 모든 인구·결제 숫자는 '시연값'이다.
   실제 서비스는 서울 실시간 도시데이터(OA-21285)의 '잠실새내역'·'잠실종합운동장'·'창동 신경제 중심지' 권역
   12시간 예측인구(FCST_PPLTN)와 문화행사 현황, 행정동 생활인구(평소값)로 같은 구조의 값을 만든다. */
window.GY_DATA = {
  hours: ["18시", "19시", "20시", "21시", "22시", "23시", "0시", "1시"],
  days: {
    game: {
      key: "game",
      tab: "경기일",
      label: "잠실 · LG–두산 홈경기 (시연)",
      area: "잠실새내 먹자골목",
      rtdPlaces: ["잠실새내역", "잠실종합운동장"],
      event: "프로야구 LG–두산 · 잠실 대체구장(1만8천여 석)",
      eventStart: "18:30",
      eventEnd: "21:50",
      endIndex: 3.83,
      // 평소 인구(같은 요일·시간대, 생활인구 기준선) / 서울시 12시간 예측 / 행사 보정 뒤 골목예보 — 단위: 명(시연값)
      usual:    [9200, 10400, 9800, 8600, 6900, 4800, 3100, 1900],
      seoulFcst:[9800, 11200, 10900, 9600, 8100, 5600, 3400, 2000],
      yebo:     [9800, 11200, 10900, 10800, 15900, 9400, 4300, 2100],
      peakIdx: 4,
      peakText: "22~23시",
      multiple: 2.3,
      closeFrom: "23:00",
      closeTo: "24:00",
      lastOrder: "23:30",
      lastTrain: "0시 1분",
      lastTrainLine: "2호선 잠실새내역 막차(시연값)",
      crowd: "붐빔",
      verdict: "extend",
      yesterday: { pays: 38, diff: "+41%" }
    },
    normal: {
      key: "normal",
      tab: "평일",
      label: "잠실 · 경기 없는 평일 (시연)",
      area: "잠실새내 먹자골목",
      rtdPlaces: ["잠실새내역"],
      event: "오늘 주변 행사 없음",
      eventStart: null,
      eventEnd: null,
      endIndex: null,
      usual:    [9200, 10400, 9800, 8600, 6900, 4800, 3100, 1900],
      seoulFcst:[9000, 10100, 9500, 8300, 6600, 4500, 2900, 1800],
      yebo:     [9000, 10100, 9500, 8300, 6600, 4500, 2900, 1800],
      peakIdx: 1,
      peakText: "19~20시",
      multiple: 0.97,
      closeFrom: "23:00",
      closeTo: "23:00",
      lastOrder: "22:30",
      lastTrain: "0시 1분",
      lastTrainLine: "2호선 잠실새내역 막차(시연값)",
      crowd: "여유",
      verdict: "usual",
      yesterday: { pays: 12, diff: "−3%" }
    },
    concert: {
      key: "concert",
      tab: "공연일",
      label: "창동 · 서울아레나 공연 (2단계 시연)",
      area: "창동역 상점가(달빛야장)",
      rtdPlaces: ["창동 신경제 중심지"],
      event: "대중음악 공연 · 서울아레나(1만8천 석)",
      eventStart: "19:00",
      eventEnd: "21:40",
      endIndex: 3.67,
      usual:    [5400, 6100, 5600, 4700, 3500, 2300, 1400, 800],
      seoulFcst:[6200, 7400, 7900, 6100, 4200, 2700, 1500, 900],
      yebo:     [6200, 7400, 7900, 7600, 7300, 3900, 1700, 900],
      peakIdx: 4,
      peakText: "22~23시",
      multiple: 2.1,
      closeFrom: "23:00",
      closeTo: "24:00",
      lastOrder: "23:30",
      lastTrain: "0시 30분",
      lastTrainLine: "1·4호선 창동역 막차(시연값)",
      crowd: "약간 붐빔",
      verdict: "extend",
      yesterday: { pays: 27, diff: "+33%" }
    }
  },
  // 가게 이름은 실존 상호가 아니다. 좌표는 도식 지도 위치(0~360 × 0~300).
  stores: {
    jamsil: [
      { id: "me", name: "우리 가게 · 치킨집 1", kind: "치킨·호프", x: 150, y: 120, crowd: "여유", mine: true },
      { id: "a", name: "가게 A · 고깃집", kind: "고기구이", x: 112, y: 92, crowd: "여유", ext: true },
      { id: "b", name: "가게 B · 포차", kind: "주점", x: 190, y: 96, crowd: "보통", ext: true },
      { id: "c", name: "가게 C · 분식", kind: "분식", x: 128, y: 160, crowd: "붐빔", ext: true },
      { id: "d", name: "가게 D · 이자카야", kind: "주점", x: 206, y: 150, crowd: "여유", ext: true },
      { id: "e", name: "가게 E · 국밥집", kind: "한식", x: 86, y: 140, crowd: "보통", ext: false },
      { id: "f", name: "가게 F · 치킨집 2", kind: "치킨·호프", x: 170, y: 186, crowd: "붐빔", ext: false },
      { id: "g", name: "가게 G · 곱창집", kind: "곱창", x: 98, y: 194, crowd: "여유", ext: true },
      { id: "h", name: "가게 H · 카페", kind: "카페", x: 226, y: 112, crowd: "보통", ext: false }
    ],
    changdong: [
      { id: "me", name: "우리 가게 · 전집", kind: "전·막걸리", x: 150, y: 128, crowd: "여유", mine: true },
      { id: "a", name: "가게 A · 야장 포차", kind: "주점", x: 120, y: 96, crowd: "보통", ext: true },
      { id: "b", name: "가게 B · 닭강정", kind: "분식", x: 190, y: 104, crowd: "여유", ext: true },
      { id: "c", name: "가게 C · 순대국", kind: "한식", x: 106, y: 168, crowd: "여유", ext: true },
      { id: "d", name: "가게 D · 호프", kind: "치킨·호프", x: 198, y: 170, crowd: "약간 붐빔", ext: false },
      { id: "e", name: "가게 E · 떡볶이", kind: "분식", x: 150, y: 196, crowd: "보통", ext: true }
    ]
  },
  sources: [
    ["서울시 실시간 도시데이터 (OA-21285)", "서울 열린데이터광장 · API", "실시간·12시간 예측인구, 혼잡도, 실시간 상권(카드소비), 문화행사 현황"],
    ["서울시 문화행사 정보 (OA-15486)", "서울 열린데이터광장 · API", "오늘 끝나는 공연의 장소·시간 → 종료 시각 보정"],
    ["서울시 상권분석서비스(추정매출-상권)", "서울 열린데이터광장 · 파일", "시간대별 매출 비중 → 연장 추천 업종"],
    ["[내국인] 행정동별 서울 생활인구(250m) (OA-23016)", "서울 열린데이터광장 · 파일·API", "같은 요일·시간대 평소 인구 기준선"],
    ["서울시 지하철 호선별 역별 시간대별 승하차 인원", "서울 열린데이터광장 · 파일", "22~24시 귀가 몰림, 막차 안내"],
    ["KBO 리그 경기 일정 · 공연장 좌석 규모", "외부 공개 자료", "경기 시작 시각·관람 인원 상한"]
  ]
};
