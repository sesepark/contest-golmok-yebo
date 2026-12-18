(function () {
  var D = window.GY_DATA;
  var P = window.GY_PRESET || {};
  var state = { day: P.day || "game", view: P.view || "owner", close: null };
  var chart = null;

  function $(s) { return document.querySelector(s); }
  function key() { return "gy-ext-" + state.day; }
  function getExt() {
    if (P.ext !== undefined && !state._touched) return P.ext ? (P.close || day().closeTo) : null;
    try { return localStorage.getItem(key()); } catch (e) { return null; }
  }
  function setExt(v) {
    state._touched = true;
    try { if (v) localStorage.setItem(key(), v); else localStorage.removeItem(key()); } catch (e) {}
  }
  function day() { return D.days[state.day]; }
  function stores() { return state.day === "concert" ? D.stores.changdong : D.stores.jamsil; }
  function isOpen(s, ext) { if (s.mine) return !!ext; return s.ext && (day().verdict === "extend" || s.id === "a" || s.id === "g"); }
  function fmt(n) { return n.toLocaleString("ko-KR"); }

  /* ── 날짜 고르기 · 탭 ── */
  function renderDays() {
    var html = "";
    ["game", "normal", "concert"].forEach(function (k) {
      html += '<button data-day="' + k + '" class="' + (k === state.day ? "on" : "") + '">' + D.days[k].tab + "</button>";
    });
    $("#days").innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll("#days button"), function (b) {
      b.onclick = function () { state.day = b.getAttribute("data-day"); state._touched = true; renderAll(); };
    });
  }
  function renderTabs() {
    Array.prototype.forEach.call(document.querySelectorAll(".tabs button"), function (b) {
      var v = b.getAttribute("data-view");
      b.className = v === state.view ? "on" : "";
      b.onclick = function () { state.view = v; renderTabs(); if (v === "owner" && chart) setTimeout(function(){chart.resize();}, 0); };
    });
    Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (p) {
      p.className = "panel" + (p.id === "p-" + state.view ? " on" : "");
    });
  }

  /* ── ① 사장님 화면 ── */
  function renderOwner() {
    var d = day(), ext = getExt();
    var isExt = d.verdict === "extend";
    var push = $("#push");
    push.className = "card push" + (isExt ? "" : " calm");
    var msg = isExt
      ? "오늘 " + d.event.split(" · ")[0] + " <b>" + d.eventEnd + " 종료 예상</b>. " + d.peakText + " 골목 주변 인구가 평소의 <b>" + d.multiple + "배</b>예요. 1시간 더 열까요?"
      : "오늘은 주변 행사가 없어요. 밤 인구는 <b>평소와 비슷</b>합니다. 평소대로 닫으셔도 좋아요.";
    push.innerHTML =
      '<div class="meta"><span>골목예보 알림 · 16:00</span><span>' + d.area + "</span></div>" +
      '<div class="msg">' + msg + "</div>" +
      '<div class="mult"><span class="n">' + (isExt ? d.multiple + "배" : "평소") + '</span><span class="t">' +
      (isExt ? d.peakText + " · 평소 대비 예상 인구" : "오늘 밤 예상 인구") + "</span></div>";

    $("#eventline").innerHTML = d.event + (d.eventEnd ? " · " + d.eventStart + " 시작 → <b>" + d.eventEnd + " 종료</b>" : "");
    drawChart();

    var rec = $("#rec");
    if (isExt) {
      rec.innerHTML = d.closeFrom + " → " + d.closeTo + " 연장 추천 <span>· 라스트오더 " + d.lastOrder + "</span>";
    } else {
      rec.innerHTML = "평소대로 " + d.closeFrom + " 마감 추천 <span>· 라스트오더 " + d.lastOrder + "</span>";
    }
    var times = isExt ? ["23:30", "24:00", "01:00"] : ["23:30", "24:00"];
    var chosen = ext || state.close || (isExt ? d.closeTo : null);
    $("#times").innerHTML = times.map(function (t) {
      return '<button data-t="' + t + '" class="' + (t === chosen ? "on" : "") + '">' + t + "까지</button>";
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("#times button"), function (b) {
      b.onclick = function () { state.close = b.getAttribute("data-t"); if (getExt()) setExt(state.close); renderOwner(); renderMap(); renderOps();
        Array.prototype.forEach.call(document.querySelectorAll("#times button"), function (x) { x.className = x.getAttribute("data-t") === state.close ? "on" : ""; }); };
    });
    var go = $("#go");
    go.className = "btn go" + (ext ? " done" : "");
    go.textContent = ext ? "✓ 오늘 " + ext + "까지 엽니다" : "오늘 1시간 더 열기";
    go.onclick = function () {
      if (getExt()) setExt(null); else setExt(state.close || chosen || "24:00");
      renderOwner(); renderMap(); renderOps();
    };
    $("#no").onclick = function () { setExt(null); renderOwner(); renderMap(); renderOps(); };
    var ok = $("#ok");
    ok.className = "ok" + (ext ? " on" : "");
    ok.innerHTML = ext ? "시민 지도 ‘오늘 늦게까지 여는 골목’에 우리 가게가 켜졌어요. 구장 출구 QR·제휴 카드 앱에도 함께 보여요." : "";
    $("#yday").innerHTML = '<div class="big">' + d.yesterday.diff + '</div><p>어제 22~24시 <b>골목 전체 카드 결제</b>, 평소 같은 요일 대비 ' + d.yesterday.diff + '. 가게별 숫자는 POS 연동 뒤에 보여요.<span class="demo-badge">시연값</span></p>';
  }

  function drawChart() {
    var d = day(), el = $("#chart");
    if (!window.echarts) return;
    if (!chart) chart = echarts.init(el, null, { renderer: "svg" });
    var mark = d.endIndex !== null ? [{ xAxis: d.endIndex, label: { formatter: "종료 " + d.eventEnd, color: "#14213D", fontWeight: 700, fontSize: 11 } }] : [];
    chart.setOption({
      animation: false,
      grid: { left: 6, right: 8, top: 22, bottom: 4, containLabel: true },
      xAxis: { type: "category", data: D.hours, axisTick: { show: false }, axisLine: { lineStyle: { color: "#d5d6d0" } },
        axisLabel: { color: "#5d6470", fontSize: 12 } },
      yAxis: { type: "value", splitNumber: 3, axisLabel: { color: "#8a909a", fontSize: 12, formatter: function (v) { return v >= 10000 ? (v / 10000) + "만" : (v / 1000) + "천"; } },
        splitLine: { lineStyle: { color: "#ececE7", type: "dashed" } } },
      series: [
        { name: "평소", type: "bar", data: d.usual, barGap: "8%", barMaxWidth: 14, itemStyle: { color: "#9AA0A6", borderRadius: [3, 3, 0, 0] } },
        { name: "오늘 예보", type: "bar", data: d.yebo, barMaxWidth: 14,
          itemStyle: { color: function (p) { return d.verdict === "extend" && p.dataIndex >= 4 && p.dataIndex <= 5 ? "#FCA311" : "#14213D"; }, borderRadius: [3, 3, 0, 0] },
          markLine: { symbol: "none", lineStyle: { color: "#FCA311", type: "solid", width: 2 }, data: mark } }
      ]
    }, true);
    window.__chartsReady = true;
  }

  /* ── ② 시민 지도 ── */
  function mapSvg(list, ext) {
    var concert = state.day === "concert";
    var s = '<svg class="map" viewBox="0 0 360 260" xmlns="http://www.w3.org/2000/svg">';
    s += '<rect width="360" height="260" fill="#1b2a4a"/>';
    // 큰길
    s += '<g stroke="#2f4270" stroke-width="16" stroke-linecap="round">' +
      '<line x1="0" y1="62" x2="360" y2="62"/><line x1="0" y1="228" x2="360" y2="228"/><line x1="58" y1="0" x2="58" y2="260"/></g>';
    // 골목
    s += '<g stroke="#26375e" stroke-width="7">' +
      '<line x1="58" y1="120" x2="250" y2="120"/><line x1="58" y1="170" x2="250" y2="170"/>' +
      '<line x1="110" y1="62" x2="110" y2="228"/><line x1="160" y1="62" x2="160" y2="228"/><line x1="210" y1="62" x2="210" y2="228"/></g>';
    s += '<rect x="62" y="70" width="190" height="152" rx="10" fill="none" stroke="#FCA311" stroke-opacity=".35" stroke-dasharray="4 4"/>';
    s += '<text x="66" y="84" font-size="10" fill="#FCA311" fill-opacity=".85" font-weight="700">' + (concert ? "창동역 상점가 · 달빛야장" : "잠실새내 먹자골목") + "</text>";
    // 행사장
    s += '<rect x="272" y="86" width="80" height="112" rx="40" fill="#2a3d68" stroke="#55689a"/>';
    s += '<text x="312" y="136" font-size="11" fill="#dfe4ee" text-anchor="middle" font-weight="700">' + (concert ? "서울아레나" : "잠실") + "</text>";
    s += '<text x="312" y="151" font-size="11" fill="#dfe4ee" text-anchor="middle" font-weight="700">' + (concert ? "공연장" : "대체구장") + "</text>";
    s += '<text x="312" y="168" font-size="9.5" fill="#FCA311" text-anchor="middle">' + day().eventEnd + " 종료</text>";
    // 퇴장 흐름
    s += '<path d="M272 120 C 255 120, 255 120, 238 120" stroke="#FCA311" stroke-width="2.5" fill="none" marker-end="url(#ar)"/>';
    s += '<path d="M272 166 C 255 166, 255 170, 238 170" stroke="#FCA311" stroke-width="2.5" fill="none" marker-end="url(#ar)"/>';
    s += '<defs><marker id="ar" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#FCA311"/></marker></defs>';
    // 역
    s += '<circle cx="58" cy="228" r="9" fill="#fff" stroke="#3aa655" stroke-width="4"/>';
    s += '<text x="72" y="250" font-size="10.5" fill="#dfe4ee" font-weight="700">' + (concert ? "창동역" : "잠실새내역") + "</text>";
    // 가게
    list.forEach(function (st) {
      var on = isOpen(st, ext);
      if (on) {
        s += '<circle cx="' + st.x + '" cy="' + st.y + '" r="13" fill="#FCA311" fill-opacity=".22"/>';
        s += '<circle cx="' + st.x + '" cy="' + st.y + '" r="6.5" fill="#FCA311" stroke="#fff" stroke-width="' + (st.mine ? 2.5 : 1) + '"/>';
      } else {
        s += '<circle cx="' + st.x + '" cy="' + st.y + '" r="5" fill="#475a86"/>';
      }
      if (st.mine) s += '<text x="' + (st.x + 10) + '" y="' + (st.y - 9) + '" font-size="10" fill="' + (ext ? "#FCA311" : "#9fb0d0") + '" font-weight="800">우리 가게</text>';
    });
    s += "</svg>";
    return s;
  }
  var order = { "여유": 0, "보통": 1, "약간 붐빔": 2, "붐빔": 3 };
  function renderMap() {
    var d = day(), ext = getExt(), list = stores();
    $("#maptitle").innerHTML = "<h3>오늘 늦게까지 여는 골목</h3><span>" + d.area + "</span>";
    $("#mapsvg").innerHTML = mapSvg(list, ext);
    var open = list.filter(function (s) { return isOpen(s, ext); })
      .sort(function (a, b) { return order[a.crowd] - order[b.crowd]; });
    var html = "";
    open.forEach(function (s) {
      var until = s.mine ? ext : (s.id.charCodeAt(0) % 2 ? "24:00" : "01:00");
      html += '<li class="' + (s.mine ? "mine" : "") + '"><span class="pin"></span><span class="name">' + s.name +
        "<small>" + s.kind + " · " + until + "까지</small></span>" +
        '<span class="chip ' + s.crowd.split(" ")[0] + '">' + s.crowd + "</span></li>";
    });
    $("#openlist").innerHTML = html || '<li class="empty">오늘은 연장한 가게가 없어요.</li>';
    $("#opencount").textContent = open.length + "곳 · 덜 붐비는 순";
    $("#train").innerHTML = "🚇 <span>" + d.lastTrainLine + '</span> <b style="margin-left:auto">' + d.lastTrain + "</b>";
  }

  /* ── ③ 운영 현황 ── */
  function renderOps() {
    var d = day(), ext = getExt(), list = stores();
    var n = list.filter(function (s) { return isOpen(s, ext); }).length;
    var peak = d.yebo[d.peakIdx], usual = d.usual[d.peakIdx];
    $("#kpis").innerHTML =
      '<div class="kpi"><div class="v">' + n + "/" + list.length + '</div><div class="l">오늘 연장한 가게</div></div>' +
      '<div class="kpi"><div class="v">' + (Math.round(peak / usual * 10) / 10) + '배</div><div class="l">' + d.peakText + " 예보 / 평소</div></div>" +
      '<div class="kpi"><div class="v">' + fmt(peak) + '</div><div class="l">' + d.peakText + " 예보 인구(명)</div></div>" +
      '<div class="kpi"><div class="v">' + d.crowd + '</div><div class="l">행사 종료 직후 혼잡도</div></div>';
    $("#places").textContent = "실시간 도시데이터 권역: " + d.rtdPlaces.join(" · ");
    $("#src").innerHTML = D.sources.map(function (r) { return "<div><b>" + r[0] + "</b>" + r[1] + " — " + r[2] + "</div>"; }).join("");
  }

  function renderAll() { renderDays(); renderTabs(); renderOwner(); renderMap(); renderOps(); }
  window.addEventListener("resize", function () { if (chart) chart.resize(); });
  renderAll();
})();
/* 캡처용: 지정한 카드만 보이게 */
(function () {
  var P = window.GY_PRESET || {};
  if (!P.focus) return;
  var keep = P.focus;
  Array.prototype.forEach.call(document.querySelectorAll("#p-owner > .card"), function (c) {
    if (keep.indexOf(c.id) < 0) c.style.display = "none";
  });
})();
