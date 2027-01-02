(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem("it27." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("it27." + k, JSON.stringify(v)); } catch (e) {} },
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------------- 탭 전환 ----------------
  const views = ["days", "dine", "map", "guide", "yt", "talk", "tix", "cash", "sos"];
  function show(v) {
    if (v === "fx") v = "cash";   // 예전 환율 탭 → 가계부 위쪽으로 옮김
    if (!views.includes(v)) v = "days";
    views.forEach((x) => { $("#v-" + x).hidden = x !== v; });
    document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    store.set("view", v); document.body.dataset.v = v;
    if (v === "map") initMap();
    window.scrollTo(0, 0);
    if (v === "cash") cashJump(todayId());
    if (v === "yt") ytOpen();
  }
  document.querySelectorAll(".tabbar button").forEach((b) => b.addEventListener("click", () => show(b.dataset.v)));

  // 상단 탭(날짜·회화 분류 등)이 있는 화면: 좌우로 쓸면 손가락을 따라 밀리며 옆 탭으로 (티켓처럼)
  // 내용이 짧은 날도 화면 아래 빈 곳에서 쓸면 똑같이 넘어가도록 문서 전체에서 받는다
  {
    const SW = ["days", "dine", "map", "guide", "talk"].map((v) => $("#v-" + v));
    let sec = null, nav = null, sx = 0, sy = 0, dx = 0, mode = -1, busy = false;   // mode 0 = 아직 모름, 1 = 좌우, -1 = 아님
    const parts = () => { const a = []; for (let e = nav.nextElementSibling; e; e = e.nextElementSibling) a.push(e); return a; };
    const put = (x, ms) => parts().forEach((e) => { e.style.transition = ms ? `transform ${ms}ms ease-out` : "none"; e.style.transform = x ? `translateX(${x}px)` : ""; });
    const hscroll = (el) => { for (; el && el !== sec; el = el.parentElement) { if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true; } return false; };
    const sib = (d) => { const bs = [...nav.querySelectorAll("button")], i = bs.findIndex((b) => b.classList.contains("on")); return i < 0 ? null : bs[i + d] || null; };
    document.addEventListener("touchstart", (e) => {
      mode = -1; if (busy || e.touches.length !== 1) return;
      sec = SW.find((x) => !x.hidden); if (!sec) return; nav = sec.querySelector("nav.chips");
      const t = e.target, blank = t === document.body || t === document.documentElement || (t.tagName === "MAIN" && t.contains(sec));
      if (!(sec.contains(t) || blank)) return;   // 탭바·팝업 등은 제외
      if (t.closest && t.closest("#map, .chips, .seg, input, textarea, select")) return;
      if (hscroll(t)) return;
      mode = 0; sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0;
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (mode < 0) return;
      if (e.touches.length > 1) { if (mode > 0) put(0, 200); mode = -1; return; }
      const x = e.touches[0].clientX - sx, y = e.touches[0].clientY - sy;
      if (!mode) { if (Math.abs(x) < 10 && Math.abs(y) < 10) return; mode = Math.abs(x) > Math.abs(y) * 1.3 ? 1 : -1; if (mode < 0) return; }
      e.preventDefault();
      dx = sib(x < 0 ? 1 : -1) ? x : x / 3;   // 끝 탭이면 조금만 따라옴
      put(dx, 0);
    }, { passive: false });
    document.addEventListener("touchend", () => {
      if (mode !== 1) { mode = -1; return; } mode = -1;
      const W = sec.clientWidth || innerWidth, nb = sib(dx < 0 ? 1 : -1);
      if (!nb || Math.abs(dx) < 60) { put(0, 200); return; }
      busy = true; const s = dx < 0 ? -1 : 1, me = sec;
      put(s * W, 180);
      setTimeout(() => {
        nb.click(); window.scrollTo(0, 0); sec = me; nav = me.querySelector("nav.chips");
        put(-s * W, 0); void me.offsetWidth;
        requestAnimationFrame(() => { put(0, 220); setTimeout(() => { parts().forEach((e) => { e.style.transition = ""; e.style.transform = ""; }); busy = false; }, 240); });
      }, 180);
    }, { passive: true });
    document.addEventListener("touchcancel", () => { if (mode === 1) put(0, 200); mode = -1; }, { passive: true });
  }

  // ---------------- 일정 ----------------
  const DAYS = window.TRIP_DAYS || [];
  const DATES = DAYS.map((d) => (/(\d+\/\d+)/.exec(d.label) || [])[1]);   // "월/일"
  function todayId() { const t = new Date(), i = DATES.indexOf((t.getMonth() + 1) + "/" + t.getDate()); return i >= 0 ? DAYS[i].id : null; }
  // 여행 날짜가 되면 일정·지도·가이드·가계부 탭을 모두 그날로 맞춘다 (그 뒤 직접 고른 탭은 그대로 둠)
  let lastToday = null;
  function syncToday() { const t = todayId(); if (!t || t === lastToday) return false; lastToday = t; ["day", "mapday", "gday"].forEach((k) => store.set(k, t)); return true; }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return; checkUpdate(false);
    if (say.hidden && box.hidden && big.hidden && tk.hidden && syncToday()) { renderDay(store.get("day")); if (map) renderMapDay(store.get("mapday")); renderGuide(); if (!$("#v-cash").hidden) cashJump(todayId()); }
  });
  function chipLabel(d) { return d.label.replace(/^DAY \d+ · /, ""); }
  function renderDayTabs(target, cur, onPick, list = DAYS) {
    target.innerHTML = list.map((d) => `<button data-id="${d.id}" class="${d.id === cur ? "on" : ""}">${esc(chipLabel(d))}</button>`).join("");
    target.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => onPick(b.dataset.id)));
    const on = target.querySelector(".on"); if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  }
  const HERO = { day1: "h_fco", day2: "g_colo_out", day3: "w_sanpietro", day4: "w_michel", day5: "g_duomo_mi", day6: "g_terrazze", day7: "h_icn" };
  const icon = (v) => $(`.tabbar [data-v="${v}"] svg`).outerHTML;
  function renderDay(id) {
    store.set("day", id);
    const d = DAYS.find((x) => x.id === id) || DAYS[0];
    renderDayTabs($("#daytabs"), d.id, renderDay);
    const verKey = "ver." + d.id; let vi = store.get(verKey, 0); if (!d.versions[vi]) vi = 0;
    const [no, date] = d.label.split(" · "), [where, stay] = d.title.split(" · 🏨 ");
    const go = ((window.TRIP_PLACES || {})[d.id] ? `<button id="tomap">${icon("map")}<span>지도 보기</span></button>` : "") +
      ((window.TRIP_GUIDE || []).some((m) => m.day.startsWith(chipLabel(d))) ? `<button id="toguide">${icon("guide")}<span>가이드 듣기</span></button>` : "");
    let h = `<div class="hero"><img src="img/${HERO[d.id]}.jpg" alt=""><div class="dayhead"><small>${esc(no)}</small><h2>${esc(date)}</h2><p>${esc(where)}</p>${stay ? `<p class="stay">${esc(stay)}</p>` : ""}</div>${go ? `<div class="go">${go}</div>` : ""}</div>`;
    if (d.versions.length > 1) {
      h += `<div class="seg" id="vers">` + d.versions.map((v, i) => `<button data-i="${i}" class="${i === vi ? "on" : ""}">${esc(v.label)}</button>`).join("") + `</div>`;
    }
    h += `<div class="daytix"></div><ul class="tl">${d.versions[vi].html}</ul>`;
    if (d.rain) h += `<details class="rain"><summary>${esc(d.rain.title)}</summary>${d.rain.html}</details>`;
    $("#day").innerHTML = h;
    dayTix(d.id);
    const vers = $("#vers");
    if (vers) vers.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { store.set(verKey, +b.dataset.i); renderDay(d.id); }));
    if ($("#tomap")) $("#tomap").addEventListener("click", () => { store.set("mapday", d.id); show("map"); renderMapDay(d.id); });
    if ($("#toguide")) $("#toguide").addEventListener("click", () => { store.set("gday", d.id); renderGuide(); show("guide"); });
  }
  // ---------------- 사진 크게 보기(팝업) ----------------
  const box = $("#box"), tk = $("#tk"), pv = $("#pv"), ml = $("#ml"), mv = $("#mv");
  // ---------------- 전체 일정표: 암호화된 plan/plan.bin 을 풀어 앱 안에서 보여 준다 (오프라인 저장 때 함께 저장됨) ----------------
  let planURL = "";
  const PLAN = window.TRIP_PLAN, pbtn = $("#planbtn");
  if (PLAN && window.TRIP_KEY) { pbtn.hidden = false; pbtn.innerHTML = `📋 전체 일정표 보기 <small>${esc(PLAN.d)} 갱신</small>`; }
  pbtn.addEventListener("click", async () => {
    const t0 = pbtn.innerHTML; pbtn.disabled = true; pbtn.innerHTML = "⏳ 일정표 여는 중…";
    try {
      if (!planURL) {
        const r = await fetch(PLAN.f); if (!r.ok) throw 0;
        const b = new Uint8Array(await r.arrayBuffer());
        const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, window.TRIP_KEY, b.slice(12));
        planURL = URL.createObjectURL(new Blob([pt], { type: "text/html" }));
      }
      if ($("#pv-f").src !== planURL) $("#pv-f").src = planURL;
      $("#pv-d").textContent = PLAN.d + " 갱신";
      pv.hidden = false; document.body.style.overflow = "hidden"; history.pushState({ box: 1 }, "");
    } catch (e) { alert(navigator.onLine ? "일정표를 열지 못했어요. 잠시 뒤 다시 눌러 주세요." : "이 휴대폰에 아직 저장되지 않았어요. 와이파이에서 위쪽 ‘오프라인 저장’을 먼저 눌러 주세요."); }
    finally { pbtn.disabled = false; pbtn.innerHTML = t0; }
  });
  $("#pv-x").addEventListener("click", () => closePop());
  // ---------------- 식당 페이지: menu/*.bin 을 풀어 앱 안에서 보여 준다 (오프라인 저장 때 함께 저장됨) ----------------
  const MENU = window.TRIP_MENU || {}, menuURL = {};
  async function openMenu(k) {
    const M = MENU[k]; if (!M) return alert("이 식당은 따로 페이지가 없어요.");
    try {
      if (!menuURL[k]) {
        const r = await fetch(M.f); if (!r.ok) throw 0;
        const b = new Uint8Array(await r.arrayBuffer());
        const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, window.TRIP_KEY, b.slice(12));
        menuURL[k] = URL.createObjectURL(new Blob([pt], { type: "text/html" }));
      }
      $("#mv-t").textContent = "🍽 " + M.n; setMv(menuURL[k]);
      const wasOpen = !pv.hidden || !ml.hidden; mv.hidden = false; document.body.style.overflow = "hidden";
      history.pushState({ box: 1, mv: 1 }, "");
    } catch (e) { alert(navigator.onLine ? "식당 페이지를 열지 못했어요. 잠시 뒤 다시 눌러 주세요." : "이 휴대폰에 아직 저장되지 않았어요. 와이파이에서 위쪽 ‘오프라인 저장’을 먼저 눌러 주세요."); }
  }
  // 주소를 바꾸면 브라우저 '뒤로' 기록이 쌓이므로, 매번 새 틀을 만들어 넣는다
  function setMv(u) { const o = $("#mv-f"), f = document.createElement("iframe"); f.id = "mv-f"; f.title = "식당 페이지"; if (u) f.src = u; o.replaceWith(f); }
  let skipPop = false;
  function closeMenu() { if (mv.hidden) return; mv.hidden = true; setMv(""); if (pv.hidden && ml.hidden) document.body.style.overflow = ""; if (history.state && history.state.mv) { skipPop = true; history.back(); } }
  $("#mv-x").addEventListener("click", closeMenu);
  window.addEventListener("message", (e) => { if (e.data && e.data.menu) openMenu(e.data.menu); else if (e.data === "menu-close") closeMenu(); });
  // 식당 탭
  const DINE = window.TRIP_DINE || [];
  function renderDine() {
    const days = [...new Set(DINE.map((g) => g.g.split(" ")[0]))], cur = store.get("dday", days[0]);
    $("#dinetabs").innerHTML = days.map((d) => `<button data-d="${esc(d)}" class="${d === cur ? "on" : ""}">${esc(d)}</button>`).join("");
    $("#dinetabs").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { store.set("dday", b.dataset.d); renderDine(); }));
    $("#dine").innerHTML = DINE.filter((g) => g.g.split(" ")[0] === cur).map((g) => `<div class="dg"><h3>${esc(g.g)}<span>${esc(g.s)}</span></h3><ul>` + g.r.map((r) =>
      `<li><span class="dt">${esc(r.t)}</span><span class="dn">${r.kf ? '<i class="kf"></i>' : ""}${r.k && MENU[r.k] ? `<a href="#" class="rest" data-s="${esc(r.k)}">${esc(r.n)} ›</a>` : esc(r.n)}</span>${r.tg.map(([c, t]) => `<span class="${esc(c)}">${esc(t)}</span>`).join("")}` +
      `<span class="dm">${esc(r.m)} · <b>${esc(r.c)}</b>${r.cs ? ` <small>${esc(r.cs)}</small>` : ""}</span><span class="dh">${esc(r.h)}</span></li>`).join("") + `</ul></div>`).join("");
    const on = $("#dinetabs .on"); if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  }
  renderDine();
  document.addEventListener("click", (e) => { const a = e.target.closest("a.rest"); if (a) { e.preventDefault(); openMenu(a.dataset.s); } });
  function openPhoto(src, cap) {
    const im = $("#box-img"); im.classList.remove("zoom"); im.src = src; im.alt = cap;
    $("#box-cap").innerHTML = esc(cap);
    box.hidden = false; document.body.style.overflow = "hidden";
    history.pushState({ box: 1 }, "");            // 휴대폰 '뒤로' 버튼으로도 닫히게
  }
  // 팝업 공통: 닫기 단추·바깥 누르기·Esc·휴대폰 '뒤로' 모두 같은 길로 닫힌다
  // 티켓을 보는 동안에는 브라우저의 화면 확대(두 번 톡, 화면 전체 벌리기)를 막고, 사진만 두 손가락으로 확대
  function noZoom(on) { const m = document.querySelector('meta[name="viewport"]'); if (m) m.content = "width=device-width, initial-scale=1, viewport-fit=cover" + (on ? ", maximum-scale=1, user-scalable=no" : ""); }
  function hideAll() { fxBack(); mv.hidden = true; ml.hidden = true; pv.hidden = true; box.hidden = true; say.hidden = true; big.hidden = true; tk.hidden = true; noZoom(false); awake(false); document.body.style.overflow = ""; stopSay(); }
  // 환율 계산: 가계부 제목 옆 버튼 → 팝업(#ml)에 계산기를 잠시 옮겨 보여 줌. 닫으면 제자리(#fxhold)로
  const fxc = $("#fxcard"), fxBack = () => { if (fxc.parentNode !== $("#fxhold")) { $("#fxhold").appendChild(fxc); ml.classList.remove("fx"); } };
  $("#fxbtn").addEventListener("click", () => { $("#ml-t").textContent = "환율 계산"; $("#ml-b").innerHTML = ""; $("#ml-b").appendChild(fxc); ml.classList.remove("yt"); ml.classList.add("fx"); ml.hidden = false; document.body.style.overflow = "hidden"; history.pushState({ box: 1 }, ""); });
  function closePop() { if (mv.hidden && ml.hidden && pv.hidden && box.hidden && say.hidden && big.hidden && tk.hidden) return; hideAll(); if (history.state && history.state.box) history.back(); }
  window.addEventListener("popstate", () => { if (skipPop) { skipPop = false; return; } if (!mv.hidden && (!pv.hidden || !ml.hidden)) { mv.hidden = true; setMv(""); return; } hideAll(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
  box.addEventListener("click", (e) => { if (e.target.id === "box-img") e.target.classList.toggle("zoom"); else if (!e.target.closest("#box-cap")) closePop(); });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a.ph"); if (a) { e.preventDefault(); openPhoto(`img/w_${a.dataset.p}.jpg`, (window.TRIP_WAY || {})[a.dataset.p] || ""); }
    const m = e.target.closest("a.mealpop"), M = m && (window.TRIP_MEALS || {})[m.dataset.k];
    if (m) { e.preventDefault(); if (M) { fxBack(); $("#ml-t").textContent = M.t; $("#ml-b").innerHTML = M.h; $("#ml-b").scrollTop = 0; ml.hidden = false; document.body.style.overflow = "hidden"; history.pushState({ box: 1 }, ""); } }
  });
  ml.addEventListener("click", (e) => { if (e.target === ml || e.target.closest("#ml-x")) closePop(); });

  // ---------------- 유튜브 보기: 장소별 해설 영상 모음 (목록만 앱에 저장 · 재생은 유튜브 앱, 비행기·열차에서는 유튜브 앱에 미리 저장해 두기) ----------------
  const YV = window.TRIP_VIDEOS || { days: [] }, ytSaved = () => store.get("ytsaved", {});
  const ytLen = (s) => (s >= 3600 ? Math.floor(s / 3600) + "시간 " : "") + (Math.floor(s / 60) % 60) + "분";
  const ytViews = (n) => n >= 10000 ? (Math.round(n / 1000) / 10).toLocaleString("ko-KR") + "만 회" : n.toLocaleString("ko-KR") + "회";
  function ytOpen() {
    const sv = ytSaved(), all = YV.days.flatMap((d) => d.p.flatMap((p) => p.v)), done = all.filter((v) => sv[v.id]).length;
    let h = `<p class="ytnote">비행기·열차에서는 인터넷이 안 될 수 있어요. <b>출발 전 Wi-Fi에서 유튜브 앱으로 영상을 열고 '오프라인 저장'</b>을 해 두세요(유튜브 프리미엄 필요). 저장한 영상은 오른쪽 칸에 체크해 두면 이 폰에 기억돼요. <span class="sub">저장 표시 ${done}/${all.length}개 · 조회수 ${esc(YV.asof)} 기준</span></p>`;
    h += YV.days.map((d) => `<h3 class="ytday">${esc(d.d)}</h3>` + d.p.map((p) => `<div class="ytpl">${esc(p.n)}</div>` + p.v.map((v) =>
      `<div class="ytv"><a href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener"><span class="ytth"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${v.id}/mqdefault.jpg" onerror="this.remove()"><i>${ytLen(v.sec)}</i></span><span class="ytt"><b>${esc(v.t)}</b><small>${esc(v.ch)} · ${ytViews(v.views)} · ${esc(v.date.slice(0, 7).replace("-", "."))}</small></span></a><label class="ytck"><input type="checkbox" data-yt="${v.id}"${sv[v.id] ? " checked" : ""}><span>저장함</span></label></div>`).join("")).join("")).join("");
    $("#yt").innerHTML = h;
  }
  $("#yt").addEventListener("change", (e) => { const c = e.target.closest("[data-yt]"); if (!c) return; const sv = ytSaved(); if (c.checked) sv[c.dataset.yt] = 1; else delete sv[c.dataset.yt]; store.set("ytsaved", sv); });

  // ---------------- 지도 (한글 이름 · 세 도시는 앱에 저장된 지도) ----------------
  let map, marks = [], me;
  const PL = window.TRIP_PLACES || {};
  // 지도 번호: 호텔은 🏨, 나머지는 1부터 (일정표 글의 ①②… 번호와 같게)
  Object.values(PL).forEach((D) => D.versions.forEach((v) => { let k = 0; v.points.forEach((p) => { p.dn = p.type === "hotel" ? "🏨" : /^\d+$/.test(p.n) ? String(++k) : p.n; }); }));
  const LOCAL = new Set(window.TRIP_TILES || []);
  let remote = null;
  async function tile(z, x, y, signal) {
    const n = `${z}-${x}-${y}`;
    if (LOCAL.has(n) && "DecompressionStream" in window) {
      const r = await fetch(`map/t/${n}.bin`, { signal });
      if (r.ok) return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }
    if (!remote) remote = fetch("https://tiles.openfreemap.org/planet").then((r) => r.json()).then((j) => j.tiles[0]).catch((e) => { remote = null; throw e; });
    const r = await fetch((await remote).replace("{z}", z).replace("{x}", x).replace("{y}", y), { signal });
    if (!r.ok) throw new Error("tile " + r.status);
    return r.arrayBuffer();
  }
  function initMap() {
    if (map) { setTimeout(() => map.resize(), 50); return; }
    if (!window.maplibregl) return;
    maplibregl.addProtocol("it", async (p, ac) => { const [z, x, y] = p.url.replace("it://", "").split("/"); return { data: await tile(z, x, y, ac.signal) }; });
    const base = new URL("map/", location.href).href, style = JSON.parse(JSON.stringify(window.TRIP_STYLE));
    style.sprite = base + "ofm"; style.glyphs = base + "font/{fontstack}_{range}.pbf";
    try {
      map = new maplibregl.Map({ container: "map", style, center: [12.49, 41.895], zoom: 13, maxZoom: 19, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true },
        localIdeographFontFamily: "'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif",
        locale: { "NavigationControl.ZoomIn": "크게", "NavigationControl.ZoomOut": "작게" } });
    } catch (e) { $("#map").textContent = "이 휴대폰에서는 지도를 그릴 수 없어요. 아래 목록의 길찾기를 쓰세요."; map = null; renderMapDay(store.get("mapday", "day1")); return; }
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => { drawLine(); });
    const z = () => $("#map").classList.toggle("far", map.getZoom() < 13.2); map.on("zoom", z); z();
    window.__map = map;
    renderMapDay(store.get("mapday", store.get("day", DAYS[0].id)));
    $("#locate").addEventListener("click", () => {
      if (!navigator.geolocation) return alert("이 휴대폰에서는 위치를 쓸 수 없어요");
      navigator.geolocation.getCurrentPosition((p) => {
        const ll = [p.coords.longitude, p.coords.latitude];
        if (me) me.remove(); const el = document.createElement("div"); el.className = "me";
        me = new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map); map.easeTo({ center: ll, zoom: 16 });
      }, () => alert("위치를 가져오지 못했어요 (위치 권한 확인)"), { enableHighAccuracy: true, timeout: 10000 });
    });
  }
  const gdir = (ll) => `https://www.google.com/maps/dir/?api=1&destination=${ll[0]},${ll[1]}&travelmode=walking&hl=ko`;
  // 방문지 외관 사진 (팝업 왼쪽, tools/place_thumb.json)
  const pphOf = (name) => { const m = (window.TRIP_PPH || []).find((x) => name.includes(x[0])); return m ? `<img src="${m[1]}" alt="외관"${m[2] ? ` title="사진: ${esc(m[2])} (구글 지도)"` : ""}>` : ""; };
  const photoOf = (name) => { const m = (window.TRIP_MAPPHOTO || []).find((x) => name.includes(x[0])); return m ? ` <a href="#" class="ph" data-p="${m[1]}">📷 사진 보기</a>` : ""; };
  let line = null;
  function drawLine() {
    if (!map || !map.isStyleLoaded() && !map.getSource("route")) { if (map) map.once("idle", drawLine); return; }
    if (!line) return;
    const data = { type: "Feature", geometry: { type: "LineString", coordinates: line.pts.map((p) => [p[1], p[0]]) } };
    if (map.getSource("route")) { map.getSource("route").setData(data); map.setPaintProperty("route", "line-color", line.color); return; }
    map.addSource("route", { type: "geojson", data });
    map.addLayer({ id: "route-b", type: "line", source: "route", paint: { "line-color": "#fff", "line-width": 6, "line-opacity": 0.8 } });
    map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": line.color, "line-width": 3.5 } });
  }
  function fit(pts) {
    if (!map || !pts.length) return;
    const b = new maplibregl.LngLatBounds(); pts.forEach((p) => b.extend([p.ll[1], p.ll[0]]));
    map.fitBounds(b, { padding: { top: 46, bottom: 34, left: 40, right: 48 }, maxZoom: 16, duration: 0 });
  }
  // 그날 식당 후보: TRIP_DINE 의 "1/14(목) 점심" 묶음에서
  const RLL = window.TRIP_REST || {}, SIGN = window.TRIP_SIGN || {}, LC = { "아침": "#d97706", "간식": "#db2777", "밤 간식": "#db2777", "점심": "#2e8b57", "저녁": "#8e44ad", both: "#c0392b" };
  const DAYOF = Object.fromEntries(DAYS.map((d) => [(d.label.match(/\d+\/\d+/) || [""])[0], d.id]));   // "1/15" → "day3" (날짜는 암호화된 일정에서)
  function restOf(id) {
    const o = {};
    (window.TRIP_DINE || []).forEach((g) => {
      const m = g.g.match(/^(\d+\/\d+)\S*\s*(밤 간식|아침|간식|점심|저녁)?/); if (!m || DAYOF[m[1]] !== id) return; const ml = m[2] || (g.g.includes("저녁") ? "저녁" : "점심");
      g.r.forEach((r) => { if (!r.k || !RLL[r.k]) return; const x = o[r.k] = o[r.k] || { k: r.k, n: r.n, ml: [], b: false, w: "" };
        if (!x.ml.includes(ml)) x.ml.push(ml); r.tg.forEach(([c, t]) => { if (c.includes("done")) x.b = true; if (c.includes("wait")) x.w = t; }); });
    });
    return Object.values(o);
  }
  function renderMapDay(id) {
    if (!PL[id]) id = DAYS.findIndex((d) => d.id === id) > 5 ? "day6" : "day1";
    store.set("mapday", id);
    renderDayTabs($("#maptabs"), id, renderMapDay, DAYS.filter((d) => PL[d.id]));
    const P = PL[id], key = (P.opt ? "mapopt." : "ver.") + id; let vi = store.get(key, 0); if (!P.versions[vi]) vi = 0;
    const V = P.versions[vi];
    $("#mapvers").innerHTML = P.versions.length > 1 ? P.versions.map((v, i) => `<button data-i="${i}" class="${i === vi ? "on" : ""}" title="${esc(v.label)}">${esc(v.label.replace(/한 일정$/, ""))}</button>`).join("") : "";   // 도시 버튼과 한 줄에 들어가게 짧게 (🔥 빡빡 · 🌿 널널)
    $("#mapvers").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { store.set(key, +b.dataset.i); renderMapDay(id); if (!P.opt && store.get("day") === id) renderDay(id); }));
    // 구역 버튼 (하루에 두 도시를 다니는 날)
    const regs = [...new Set(V.points.map((p) => p.r))], cnt = (r) => V.points.filter((p) => p.r === r).length;
    const main = { day1: null, day4: "피렌체", day6: "밀라노" }[id]; let cur = main === undefined ? regs.slice().sort((a, b) => cnt(b) - cnt(a))[0] : main;
    const drawRegs = () => {
      $("#mapregs").innerHTML = regs.length > 1 ? [...regs, null].map((r) => `<button data-r="${r || ""}" class="${r === cur ? "on" : ""}">${r || "전체"}</button>`).join("") : "";
      $("#mapregs").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { cur = b.dataset.r || null; drawRegs(); fit(V.points.filter((p) => !cur || p.r === cur)); }));
    };
    drawRegs();
    $("#maplist").innerHTML = V.points.map((p, i) => `<li data-i="${i}"><span><span class="num" style="background:${V.color}">${p.dn}</span>${p.t ? `<b>${p.t}</b> ` : ""}${esc(p.name)}${photoOf(p.name)}</span><a href="${gdir(p.ll)}" target="_blank" rel="noopener">길찾기 ↗</a></li>`).join("");
    if (!map) return;
    marks.forEach((m) => m.remove()); marks = [];
    const by = new Map(); V.points.forEach((p) => { const k = p.ll.join(); by.has(k) ? by.get(k).push(p) : by.set(k, [p]); });   // 같은 곳을 여러 번 들르면 번호를 합침
    by.forEach((ps) => {
      const p = ps[0], el = document.createElement("div"); el.className = "mk";
      el.innerHTML = `<span style="background:${V.color}">${[...new Set(ps.map((x) => x.dn))].join("·")}</span><em>${esc(p.name.replace(/ \(.*$/, ""))}</em>`;
      const ph = pphOf(p.name), pop = new maplibregl.Popup({ offset: 16, maxWidth: "264px" }).setHTML(`<div class="rpop">${ph}<div><b>${esc(p.name)}</b>${ps.map((x) => `<br>${x.t} ${esc(x.d)}`).join("")}<br>${photoOf(p.name)} <a href="${gdir(p.ll)}" target="_blank" rel="noopener">길찾기</a></div></div>`);
      marks.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([p.ll[1], p.ll[0]]).setPopup(pop).addTo(map));
    });
    // 식당 (식당 탭의 그날 후보 전부, 웹 일정표 지도와 같은 색)
    const RS = restOf(id), near = (ll) => { let b = null, bd = 1e9; V.points.forEach((p) => { const d = (p.ll[0] - ll[0]) ** 2 + (p.ll[1] - ll[1]) ** 2; if (d < bd) { bd = d; b = p.r; } }); return b; };
    RS.forEach((r) => {
      const ll = RLL[r.k], c = r.ml.length > 1 ? LC.both : (LC[r.ml[0]] || "#7a5c2e"), el = document.createElement("div"); el.className = "mk r" + (r.b ? " b" : "");
      el.innerHTML = `<span style="background:${c}">🍴</span><em>${esc(r.n.replace(/ \(.*$/, ""))}</em>`;
      const sg = SIGN[r.k], pop = new maplibregl.Popup({ offset: 14, maxWidth: "264px" }).setHTML(`<div class="rpop">${sg ? `<img src="${sg[0]}" alt="간판" title="사진: ${esc(sg[1] || "")} (구글 지도)">` : ""}<div><b>${esc(r.n)}</b><br>${esc(r.ml.join("·"))}${r.b ? " · <b>예약 완료</b>" : ""}${r.w ? ` · ${esc(r.w)}` : ""}<br><a href="#" class="rest mbtn" data-s="${r.k}">메뉴 보기</a> <a href="${gdir(ll)}" target="_blank" rel="noopener">길찾기</a></div></div>`);
      marks.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([ll[1], ll[0]]).setPopup(pop).addTo(map));
    });
    // 들를 상점 (🛍️, 번호 없음 · tools/shops.json)
    const SH = (window.TRIP_SHOP || []).filter((s) => s.days.includes(id));
    SH.forEach((s) => {
      const el = document.createElement("div"); el.className = "mk r s"; el.innerHTML = `<span style="background:#1f7a8c">🛍️</span><em>${esc(s.n)}</em>`;
      const pop = new maplibregl.Popup({ offset: 14, maxWidth: "264px" }).setHTML(`<div class="rpop">${pphOf(s.n)}<div><b>${esc(s.n)}</b><br>${esc(s.d)}<br><a href="${gdir(s.ll)}" target="_blank" rel="noopener">길찾기</a></div></div>`);
      marks.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([s.ll[1], s.ll[0]]).setPopup(pop).addTo(map));
    });
    line = { pts: V.line, color: V.color }; drawLine();
    const inReg = (p) => !cur || p.r === cur;
    fit([...V.points.filter(inReg), ...RS.map((r) => ({ ll: RLL[r.k], r: near(RLL[r.k]) })).filter(inReg), ...SH.map((s) => ({ ll: s.ll, r: near(s.ll) })).filter(inReg)]);
    $("#maplist").querySelectorAll("li").forEach((li) => li.addEventListener("click", (e) => { if (e.target.closest("a")) return; const p = V.points[+li.dataset.i]; map.easeTo({ center: [p.ll[1], p.ll[0]], zoom: 16.5 }); $("#map").scrollIntoView({ block: "center", behavior: "smooth" }); }));
  }

  // ---------------- 가이드: 사진만 보이고, 누르면 흰 반투명 팝업에 글 + 음성 ----------------
  const SPEEDS = [1.0, 1.2, 1.3, 1.5, 1.8, 2.0];
  let speed = store.get("speed", 1.0), item = null; if (!SPEEDS.includes(speed)) speed = 1.0;
  const say = $("#say"), au = new Audio(), G = window.TRIP_GUIDE || [];
  au.preservesPitch = au.webkitPreservesPitch = au.mozPreservesPitch = true;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  // 아이콘은 그림(SVG)으로: 글자 ⏸ 는 휴대폰에서 노란 바탕 이모지로 보임
  const IC = { play: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>', pause: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z"/></svg>' };
  const mark = () => { $("#say-p").innerHTML = au.error ? "⚠ 소리 없음" : au.ended ? IC.play + " 다시 듣기" : au.paused ? IC.play + " 듣기" : IC.pause + " 멈춤"; };
  let nowEl = null;
  const tick = () => {
    const d = au.duration || (item && item.sec) || 0; $("#say-bar").value = d ? au.currentTime / d * 1000 : 0; $("#say-time").textContent = d ? `${mmss(au.currentTime)} / ${mmss(d)}` : "";
    let cur = null; $("#say-b").querySelectorAll(".sx").forEach((x) => { if (+x.dataset.t <= au.currentTime + 0.05) cur = x; });   // 지금 읽는 문장 표시
    if (cur !== nowEl) { if (nowEl) nowEl.classList.remove("now"); nowEl = cur; if (cur) cur.classList.add("now"); }
  };
  // 글을 문장 단위로 나눠 시각을 붙임 (누르면 그 문장부터 듣기)
  const segs = (txt, f, id) => {
    const M = ((window.TRIP_MARKS || {})[id] || []).filter((m) => m[1] === f); if (!M.length) return esc(txt);
    let h = M[0][2] > 0 ? esc(txt.slice(0, M[0][2])) : "";
    M.forEach((m, i) => { h += `<span class="sx" data-t="${m[0]}">${esc(txt.slice(m[2], i + 1 < M.length ? M[i + 1][2] : txt.length))}</span>`; });
    return h;
  };
  // 창 투명도 (작품 사진을 보면서 듣기)
  const sayOp = (v) => { v = Math.max(12, Math.min(95, +v || 82)); $("#say-o").value = v; say.style.setProperty("--sa", v / 100); say.classList.toggle("clear", v <= 12); };   // 맨 왼쪽 = 글 숨기고 작품만
  ["play", "pause", "ended", "error"].forEach((n) => au.addEventListener(n, mark));
  ["timeupdate", "loadedmetadata"].forEach((n) => au.addEventListener(n, tick));
  const play = () => { au.playbackRate = au.defaultPlaybackRate = speed; au.play().catch(mark); };
  let sayT = 0, skT = 0;
  // 작가·연도 줄에 닿으면 설명으로 건너뜀 (정확히 그 시각에 맞춰 예약)
  function skipGuard() {
    clearTimeout(skT); const k = item && item.skip; if (!k || au.paused) return; const c = au.currentTime;
    if (c >= k[0] - 0.08 && c < k[1] - 0.1) au.currentTime = k[1];
    else if (c < k[0]) skT = setTimeout(skipGuard, Math.max(20, (k[0] - c) / (au.playbackRate || 1) * 1000 - 60));
  }
  ["playing", "seeked", "ratechange"].forEach((n) => au.addEventListener(n, skipGuard));
  function stopSay() { clearTimeout(sayT); clearTimeout(skT); if (!au.paused) au.pause(); item = null; document.body.classList.remove("saying"); }
  function openSay(it) {
    pa.pause(); lit(""); item = it; $("#say-t").textContent = it.title; $("#say-s").textContent = it.sub;
    $("#say-b").innerHTML = (it.away ? `<p class="awaybox">⚠ ${esc(it.away)}</p>` : "") + (it.room ? `<p class="roomline">📍 ${esc(it.room)}</p>` : "") + `<div class="txt">${segs(it.text, "t", it.id)}</div><p class="src">근거: ${esc(it.src)}</p>` +
      (it.pro ? `<div class="pro"><h4>🎓 전공자의 설명</h4><div class="txt">${segs(it.pro, "p", it.id)}</div><p class="src">근거: ${esc(it.prosrc)}</p></div>` : "");
    nowEl = null; sayOp(store.get("sayop", 82)); document.body.classList.add("saying");
    say.hidden = false; $("#say-b").scrollTop = 0; document.body.style.overflow = "hidden"; history.pushState({ box: 1 }, "");
    // 제목은 읽고, 작가·연도 줄('s')은 건너뛰어 설명(또는 '여기 없을 수 있어요' 안내)으로
    const MK = (window.TRIP_MARKS || {})[it.id] || [], st = MK.filter((m) => m[1] === "a" || m[1] === "t").reduce((a, m) => Math.min(a, m[0]), 1e9), ss = MK.find((m) => m[1] === "s");
    it.start = 0; it.skip = ss && st < 1e9 && st > ss[0] ? [ss[0], Math.max(ss[0], st - 0.15)] : null;
    au.src = `audio/${it.id}.mp3`; if (it.start) au.addEventListener("loadedmetadata", () => { if (item === it && au.currentTime < it.start) au.currentTime = it.start; }, { once: true });
    tick(); clearTimeout(sayT); play(); mark();
  }
  $("#say-p").addEventListener("click", () => { clearTimeout(sayT); if (au.paused) { if (au.ended && item && item.start) au.currentTime = item.start; play(); } else au.pause(); });
  $("#say-o").addEventListener("input", (e) => { sayOp(e.target.value); store.set("sayop", +e.target.value); });
  $("#say-b").addEventListener("click", (e) => { const x = e.target.closest(".sx"); if (!x || !au.src) return; clearTimeout(sayT); au.currentTime = +x.dataset.t; if (au.paused) play(); tick(); });
  $("#say-bar").addEventListener("input", (e) => { if (au.duration) au.currentTime = e.target.value / 1000 * au.duration; });
  say.addEventListener("click", (e) => { if (e.target === say || e.target.closest("#say-x")) closePop(); });
  function renderSpeeds() {
    $(".saysp").innerHTML = SPEEDS.map((s) => `<button data-s="${s}" class="${s === speed ? "on" : ""}">${s.toFixed(1)}×</button>`).join("");
    $(".saysp").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { speed = +b.dataset.s; store.set("speed", speed); renderSpeeds(); au.playbackRate = au.defaultPlaybackRate = speed; }));
  }
  // 층별 약도: 번호가 있는 방을 누르면 그 방의 작품이 나온다
  const floorBox = (m) => `<div class="fmap" data-m="${m.id}"><div class="ftabs">${m.floors.map((f, i) => `<button data-f="${i}">${esc(f.name)}</button>`).join("")}</div><div class="fsvg"></div><div class="fpick" aria-live="polite"></div><p class="sub">공식 안내도(2026년 10월)를 보고 새로 그린 약도라 크기는 실제와 조금 다릅니다. 숫자는 아래 작품 번호, 회색은 공사로 닫힌 방입니다.</p></div>`;
  function initFloor(box, by) {
    const m = G.find((x) => x.id === box.dataset.m), no = (id) => m.items.findIndex((i) => i.id === id) + 1;
    const go = (n) => {
      const f = m.floors[n]; store.set("floor", n); $(".fsvg", box).innerHTML = f.svg; $(".fpick", box).innerHTML = `<p class="sub">번호가 있는 방을 눌러 보세요.</p>`;
      box.querySelectorAll(".ftabs button").forEach((b) => b.classList.toggle("on", +b.dataset.f === n));
      box.querySelectorAll(".has").forEach((r) => {
        const pick = () => {
          box.querySelectorAll(".has").forEach((x) => x.classList.toggle("on", x === r));
          $(".fpick", box).innerHTML = f.rooms[r.dataset.room].map((id) => `<button data-g="${id}"><img src="${by[id].img}" alt=""><span><b>${no(id)}. ${esc(by[id].title)}</b><small>${esc(by[id].room)}</small></span><i>▶</i></button>`).join("");
          $(".fpick", box).querySelectorAll("button").forEach((b) => b.addEventListener("click", () => openSay(by[b.dataset.g])));
          $(".fpick", box).scrollIntoView({ block: "nearest", behavior: "smooth" });
        };
        r.addEventListener("click", pick); r.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      });
    };
    box.querySelectorAll(".ftabs button").forEach((b) => b.addEventListener("click", () => go(+b.dataset.f))); go(m.floors[store.get("floor", 0)] ? store.get("floor", 0) : 0);
  }
  function renderGuide() {
    const of = (d) => G.filter((m) => m.day.startsWith(chipLabel(d))), days = DAYS.filter((d) => of(d).length);
    let cur = store.get("gday", ""), i = DAYS.findIndex((d) => d.id === cur); if (!days.some((d) => d.id === cur)) cur = (i > 0 ? days[days.length - 1] : days[0]).id;
    renderDayTabs($("#guidetabs"), cur, (id) => { store.set("gday", id); renderGuide(); window.scrollTo(0, 0); }, days);
    const list = of(DAYS.find((d) => d.id === cur)), open = list.length === 1 ? list[0].id : store.get("gopen", ""); let h = "";
    list.forEach((m) => {
      const pick = m.items.filter((i) => i.star).length;
      const total = m.items.reduce((a, i) => a + (i.sec || 0), 0);
      h += `<details class="card gsec" data-id="${m.id}" ${m.id === open ? "open" : ""}><summary><img class="th" loading="lazy" src="${m.items[0].img}" alt=""><b>${esc(m.name)}</b><span class="sub">${esc(m.day.slice(7).trim())} · ${m.items.length}개${pick ? ` (⭐ 핵심 ${pick})` : ""} · ${Math.round(total / 60)}분</span></summary><p>${esc(m.intro)}</p>` + (m.floors ? floorBox(m) : "") +
        m.items.map((it, i) => `<button class="shot${it.away ? " gone" : ""}" data-g="${it.id}" aria-label="${esc(it.title)} 듣기"><img loading="lazy" src="${it.img}" alt="">${it.away ? `<span class="room away">⚠ 여기 없을 수 있어요 · 눌러서 확인</span>` : it.room ? `<span class="room">📍 ${esc(it.room)}</span>` : ""}<span class="hear">▶ 듣기</span>${it.star ? `<span class="core">⭐ 핵심</span>` : ""}<span class="cap">${i + 1}. ${esc(it.title)}</span></button>`).join("") + `</details>`;
    });
    $("#guide").innerHTML = h + `<p class="sub">바티칸은 투어에서 해설을 들으므로, 가기 전에 미리 읽는 글로 넣었습니다(유로자전거나라 코스 순서). 글은 각 해설 끝에 적은 자료를 바탕으로 AI가 정리했습니다. 전공자의 설명은 원문을 그대로 옮긴 것이 아니라 우리말로 간추린 것입니다. '전해진다'고 한 일화는 사실로 확인된 것이 아닙니다.</p>`;
    $("#guide").querySelectorAll("details.gsec").forEach((d) => d.addEventListener("toggle", () => { if (d.open) store.set("gopen", d.dataset.id); else if (store.get("gopen") === d.dataset.id) store.set("gopen", ""); }));
    const by = {}; G.forEach((m) => m.items.forEach((it) => { by[it.id] = it; }));
    $("#guide").querySelectorAll(".fmap").forEach((b) => initFloor(b, by));
    $("#guide").querySelectorAll(".shot").forEach((b) => b.addEventListener("click", () => openSay(by[b.dataset.g])));
  }

  // ---------------- 회화: 누르면 이탈리아 사람 목소리, 🔍 = 상대에게 크게 보여 주기 ----------------
  const TALK = window.TRIP_TALK || [], pa = new Audio(), big = $("#big"); let bigp = null;
  pa.preservesPitch = pa.webkitPreservesPitch = true;
  const lit = (id) => document.querySelectorAll(".ph1").forEach((e) => e.classList.toggle("on", e.dataset.p === id));
  function speak(id, slow) { stopSay(); pa.src = `audio/${id}.mp3`; pa.playbackRate = pa.defaultPlaybackRate = slow ? 0.65 : 1; lit(id); pa.play().catch(() => lit("")); }
  pa.addEventListener("ended", () => lit(""));
  function openTr(sl, tl) { const t = $("#trtext").value.trim(); window.open(`https://translate.google.com/?sl=${sl}&tl=${tl}&op=translate${t ? "&text=" + encodeURIComponent(t) : ""}`, "_blank", "noopener"); }
  function renderTalk() {
    const T = TALK.find((t) => t.id === store.get("talk", "basic")) || TALK[0]; if (!T) return;
    $("#talktabs").innerHTML = TALK.map((t) => `<button data-t="${t.id}" class="${t === T ? "on" : ""}">${esc(t.name)}</button>`).join("");
    const on = $("#talktabs .on"); $("#talktabs").scrollLeft = on.offsetLeft - 60;
    $("#talktabs").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { store.set("talk", b.dataset.t); renderTalk(); window.scrollTo(0, 0); }));
    $("#talklist").innerHTML = `<p class="sub">${esc(T.tip)}<br>문장을 누르면 소리가 나고, 🐢는 천천히, 🔍는 상대에게 크게 보여 줍니다.</p>` + T.groups.map((g) => `<h3 class="talkg">${esc(g.name)}</h3>` + g.items.map((p) => `<div class="ph1${p.hear ? " them" : ""}" data-p="${p.id}"><button class="go"><b>${esc(p.ko)}</b><i lang="it">${esc(p.it)}</i><small>${esc(p.pr)}</small>${p.g ? `<span class="gl">${p.g.split(" · ").map((w) => { const i = w.indexOf("="); return `<em lang="it">${esc(w.slice(0, i))}</em> ${esc(w.slice(i + 1))}`; }).join(" · ")}</span>` : ""}</button><button class="sq" data-slow aria-label="천천히 듣기">🐢</button><button class="sq" data-big aria-label="크게 보여 주기">🔍</button></div>`).join("")).join("");
  }
  function initTalk() {
    $("#talk").innerHTML = `<div id="talklist"></div><details class="card tr"><summary>💬 여기 없는 말은 구글 번역으로</summary><textarea id="trtext" placeholder="한국어로 적고 아래 단추를 누르세요" aria-label="번역할 말"></textarea><div class="row"><button class="main" data-tr="ko,it">한국어 → 이탈리아어</button><button data-tr="it,ko">이탈리아어 → 한국어</button></div><p class="sub">서로 말을 주고받을 때는 구글 번역 앱의 <b>대화</b> 단추를 쓰세요. 한국에서 미리 앱을 깔고 이탈리아어를 내려받아 두면 인터넷이 없을 때도 글자 번역이 됩니다. 적은 글은 구글로 보내지니 여권·카드 번호는 적지 마세요.</p></details>`;
    $("#talk").insertBefore($(".tr"), $("#talklist")); renderTalk();
    $("#talk").addEventListener("click", (e) => {
      const tr = e.target.closest("[data-tr]"); if (tr) return openTr(...tr.dataset.tr.split(","));
      const r = e.target.closest(".ph1"), b = e.target.closest("button"); if (!r || !b) return;
      if ("big" in b.dataset) {
        bigp = r.dataset.p; $("#big-it").textContent = $("i", r).textContent; $("#big-ko").textContent = $("b", r).textContent;
        big.hidden = false; document.body.style.overflow = "hidden"; history.pushState({ box: 1 }, "");
      } else speak(r.dataset.p, "slow" in b.dataset);
    });
    $("#big-x").addEventListener("click", () => closePop()); $("#big-p").addEventListener("click", () => speak(bigp));
  }

  // ---------------- 티켓: 암호화된 묶음 파일을 열어 이 휴대폰(IndexedDB)에만 저장. 서버에는 올리지 않는다 ----------------
  const TD = { pack: null, mine: [] }; let tkc = null, tki = 0, lockw = null;
  const db = () => new Promise((ok, no) => { const r = indexedDB.open("it27-tix", 1); r.onupgradeneeded = () => r.result.createObjectStore("s"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const dbDo = async (m, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction("s", m), q = f(t.objectStore("s")); t.oncomplete = () => { d.close(); ok(q && q.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; }); };
  async function tixSave(k) { await dbDo("readwrite", (s) => s.put(TD[k], k)); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); tixDraw(); }
  function tixDraw() { renderTix(); dayTix(store.get("day")); }
  // 묶음이 없는 폰: 제목만 있는 목록(TRIP_TIXLIST)을 보여 주고, 누르면 아빠에게 요청하라고 안내
  const TIXPH = (window.TRIP_TIXLIST || []).map((t) => Object.assign({ ph: 1 }, t));
  const tixAll = () => [...(TD.pack ? TD.pack.list || [] : TIXPH), ...TD.mine];
  const tkBtn = (t) => `<button class="tkrow" data-tk="${tixAll().indexOf(t)}"><span><b>${esc(t.t)}</b><small>${esc(t.m || "")}</small></span><em>보기 ›</em></button>`;
  function dayTix(id) { const e = $(".daytix"); if (e) e.innerHTML = tixAll().filter((t) => t.d.includes(id)).concat(tixAll().filter((t) => t.d.includes("all"))).map(tkBtn).join(""); }
  function renderTix() {
    const days = DAYS.filter((d) => tixAll().some((t) => t.d.includes(d.id)));
    let h = TD.pack ? "" : `<div class="card"><h3>🎫 티켓 불러오기</h3><p>받은 <b>이탈리아_티켓묶음</b> 파일을 이 휴대폰에 저장한 뒤 아래 단추로 고르세요. 한 번만 하면 인터넷 없이도 열립니다.</p><button class="mainbtn" data-tixopen>📂 티켓묶음 파일 열기</button></div>`;
    const all = tixAll().filter((t) => t.d.includes("all")); if (all.length) h += `<h3 class="talkg">🛂 늘 필요</h3>` + all.map(tkBtn).join("");
    h += days.map((d) => `<h3 class="talkg">${esc(d.label)}</h3>` + tixAll().filter((t) => t.d.includes(d.id)).map((t) => { const i = TD.mine.indexOf(t); return i < 0 ? tkBtn(t) : `<div class="tkuse">${tkBtn(t)}<button class="del" data-tkdel="${i}" aria-label="지우기">${XB}</button></div>`; }).join("")).join("");
    h += `<div class="card"><h3>＋ 직접 추가</h3><p class="sub">새 티켓의 화면 캡처나 사진을 날짜에 넣을 수 있어요.</p><div class="tixadd"><select id="tixday" aria-label="날짜">${DAYS.map((d) => `<option value="${d.id}"${d.id === store.get("day") ? " selected" : ""}>${esc(chipLabel(d))}</option>`).join("")}</select><button data-tiximg>🖼️ 사진 고르기</button></div></div>`;
    h += `<p class="sub">티켓은 <b>이 휴대폰 안에만</b> 저장되고 인터넷에 올라가지 않습니다. 가족마다 한 번씩 불러와야 합니다.${TD.pack ? ` · 묶음 만든 때 ${esc(TD.pack.made)}` : ""}</p>`;
    if (TD.pack || TD.mine.length) h += `<div class="row">${TD.pack ? `<button data-tixopen>📂 새 묶음으로 바꾸기</button>` : ""}<button data-tixclear>🗑 이 휴대폰에서 모두 지우기</button></div>`;
    $("#tix").innerHTML = h;
  }
  async function tixUnpack(f) {
    let o; try { o = JSON.parse(await f.text()); } catch (e) {} if (!o || !o.it27tix) throw "티켓묶음 파일이 아니에요. 다른 파일을 골라 주세요.";
    const un = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); let code = window.TRIP_PACK_KEY || "";
    for (let n = 0; n < 2; n++) {
      if (!code) code = (prompt("티켓 묶음 코드를 넣어 주세요") || "").toLowerCase().replace(/[^a-z0-9]/g, ""); if (!code) throw "";
      try {
        const k0 = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
        const k = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: un(o.salt), iterations: o.n }, k0, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
        return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(o.iv) }, k, un(o.ct))));
      } catch (e) { code = ""; }
    }
    throw "티켓 묶음을 열 수 없어요. 새로 만든 파일인지 확인해 주세요.";
  }
  // 사진은 긴 쪽 2400 으로 줄여 저장
  const shrink = async (f) => { const u = URL.createObjectURL(f), i = new Image(); i.src = u; await i.decode(); const z = Math.min(1, 2400 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(i.naturalWidth * z); c.height = Math.round(i.naturalHeight * z); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); return c.toDataURL("image/jpeg", 0.9); };
  async function awake(on) { try { if (on && navigator.wakeLock) { lockw = await navigator.wakeLock.request("screen"); if (tk.hidden) awake(false); } else if (!on && lockw) { const w = lockw; lockw = null; await w.release(); } } catch (e) {} }
  function drawTk() {
    const p = tkc.p[tki], im = $("#tk-i"); im.classList.remove("zoom"); im.style.width = ""; delete im.dataset.fit; im.src = p.full;
    $("#tk-p").innerHTML = tkc.p.length > 1 ? tkc.p.map((x, i) => `<button data-i="${i}" class="${i === tki ? "on" : ""}">${esc(x.n)}</button>`).join("") : "";
    $("#tk-l").hidden = tki <= 0; $("#tk-r").hidden = tki >= tkc.p.length - 1;
  }
  // 다음·앞 사람으로 미끄러지듯 넘기기 (from: 손가락으로 끌고 있던 거리)
  let tkBusy = false;
  function tkGo(n, from) {
    const im = $("#tk-i"), W = im.parentNode.clientWidth, ease = "transform .22s ease-out";
    if (!tkc || tkBusy) return;
    if (n < 0 || n >= tkc.p.length || n === tki) { im.style.transition = ease; im.style.transform = ""; return; }
    tkBusy = true; const dir = n > tki ? -1 : 1; im.style.transition = ease; im.style.transform = `translateX(${dir * W}px)`;
    setTimeout(() => { tki = n; drawTk(); im.style.transition = "none"; im.style.transform = `translateX(${-dir * W}px)`;
      (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { void im.offsetWidth; im.style.transition = ease; im.style.transform = ""; setTimeout(() => { im.style.transition = ""; tkBusy = false; }, 240); });
    }, 220);
  }
  // 티켓 보기 전 질문 (배포판만). 맞히면 30분 동안 다시 묻지 않음
  const TKOK = "it27.tkok", TKMIN = 30;
  function tkGate() {
    const W = (window.TRIP_ENC || {}).w; if (!W || !W.length || !window.TRIP_CHECK) return Promise.resolve(true);
    let last = 0; try { last = +localStorage.getItem(TKOK) || 0; } catch (e) {}
    if (Date.now() - last < TKMIN * 60000) return Promise.resolve(true);
    return new Promise((done) => {
      let qi = Math.floor(Math.random() * W.length); const g = document.createElement("div"); g.id = "tkg";
      g.innerHTML = `<form><p>🔒 티켓을 보려면 정답을 넣어 주세요</p><b class="q"></b><input autocapitalize="none" autocomplete="off" spellcheck="false" aria-label="정답"><button class="mainbtn">보기</button><i class="er"></i><div class="row"><button type="button" data-n>다른 질문</button><button type="button" data-c>취소</button></div><small>맞히면 ${TKMIN}분 동안은 다시 묻지 않아요</small></form>`;
      document.body.appendChild(g); const fm = g.querySelector("form"), inp = g.querySelector("input"), er = g.querySelector(".er"), go = g.querySelector(".mainbtn");
      const show = () => { g.querySelector(".q").textContent = W[qi].q; inp.value = ""; er.textContent = ""; setTimeout(() => inp.focus(), 50); };
      const end = (ok) => { g.remove(); done(ok); };
      g.querySelector("[data-n]").onclick = () => { if (W.length > 1) { qi = (qi + 1 + Math.floor(Math.random() * (W.length - 1))) % W.length; show(); } };
      g.querySelector("[data-c]").onclick = () => end(false);
      fm.onsubmit = async (e) => {
        e.preventDefault(); if (go.disabled) return; go.disabled = true; go.textContent = "확인 중…";
        if (await window.TRIP_CHECK(qi, inp.value)) { try { localStorage.setItem(TKOK, String(Date.now())); } catch (x) {} end(true); }
        else { er.textContent = "정답이 아니에요. 다시 입력해 주세요."; go.disabled = false; go.textContent = "보기"; inp.select(); }
      };
      show();
    });
  }
  function initTix() {
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tk]"); if (!b) return; const t = tixAll()[+b.dataset.tk];
      if (!t || t.ph) { alert("티켓 파일이 현재 폰에 없습니다. 아빠에게 요청하세요."); return; }
      tkGate().then((ok) => { if (ok) tkOpen(t); });
    });
    function tkOpen(t) {
      tkc = t; tki = 0;
      $("#tk-t").textContent = tkc.t; $("#tk-m").textContent = tkc.m || ""; drawTk(); tk.hidden = false; noZoom(true); document.body.style.overflow = "hidden"; history.pushState({ box: 1 }, ""); awake(true);
    }
    $("#tk-p").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { tki = +b.dataset.i; drawTk(); } });
    $("#tk-x").addEventListener("click", () => closePop());
    $("#tk-l").addEventListener("click", () => tkGo(tki - 1)); $("#tk-r").addEventListener("click", () => tkGo(tki + 1));
    { // 확대 안 한 상태에서 한 손가락으로 옆으로 쓸면 사진이 손가락을 따라오다가 다음·앞 사람으로 넘어감
      const box = $(".tkpic"), im = $("#tk-i"); let s = null;
      tk.addEventListener("touchstart", (e) => { s = e.touches.length === 1 && !im.classList.contains("zoom") && !tkBusy ? { x: e.touches[0].clientX, y: e.touches[0].clientY, h: null } : null; }, { passive: true });
      tk.addEventListener("touchmove", (e) => { if (e.touches.length > 1) { if (s) im.style.transform = ""; s = null; return; } if (!s) return;
        const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y; if (s.h === null && Math.abs(dx) + Math.abs(dy) > 8) s.h = Math.abs(dx) > Math.abs(dy);
        if (s.h) { if (e.cancelable) e.preventDefault(); const edge = (dx > 0 && tki === 0) || (dx < 0 && tki === tkc.p.length - 1); im.style.transition = "none"; im.style.transform = `translateX(${edge ? dx / 3 : dx}px)`; } }, { passive: false });
      tk.addEventListener("touchend", (e) => { if (!s) return; const h = s.h, dx = e.changedTouches[0].clientX - s.x; s = null; if (!h) return;
        if (Math.abs(dx) > 50) tkGo(tki + (dx < 0 ? 1 : -1)); else { im.style.transition = "transform .2s ease-out"; im.style.transform = ""; } });
    }
    // 두 손가락으로 벌리기·오므리기. 처음 맞춘 크기 ~ 화면 폭의 10배(또는 원본 3배)까지, 손가락 사이 지점을 고정
    { const box = $(".tkpic"), im = $("#tk-i"); let st = null;
      const reset = () => { im.classList.remove("zoom"); im.style.width = ""; delete im.dataset.fit; };
      const P = (e) => { const a = e.touches[0], b = e.touches[1]; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; };
      tk.addEventListener("touchstart", (e) => { if (e.touches.length !== 2) return; e.preventDefault();
        const r = im.getBoundingClientRect(), p = P(e); if (!im.dataset.fit) im.dataset.fit = r.width;
        st = { d: p.d, w: r.width, fx: (p.x - r.left) / r.width, fy: (p.y - r.top) / r.height }; }, { passive: false });
      tk.addEventListener("touchmove", (e) => { if (!st || e.touches.length !== 2) return; e.preventDefault();
        const p = P(e), b = box.getBoundingClientRect(), fit = +im.dataset.fit, max = Math.max(im.naturalWidth * 3, b.width * 10);
        const w = Math.min(max, Math.max(fit, st.w * p.d / st.d)); im.classList.add("zoom"); im.style.width = w + "px";
        const h = w * im.naturalHeight / im.naturalWidth, ox = Math.max(0, (b.width - w) / 2), oy = Math.max(0, (b.height - h) / 2);
        box.scrollLeft = st.fx * w + ox - (p.x - b.left); box.scrollTop = st.fy * h + oy - (p.y - b.top); }, { passive: false });
      tk.addEventListener("touchend", (e) => { if (e.touches.length < 2 && st) { st = null; if (im.getBoundingClientRect().width <= +im.dataset.fit + 2) reset(); } });
      addEventListener("resize", () => { if (!st) reset(); });
    }
    $("#tix").addEventListener("click", async (e) => {
      const q = (s) => e.target.closest(s);
      if (q("[data-tixopen]")) $("#tixfile").click(); else if (q("[data-tiximg]")) $("#tiximg").click();
      else if (q("[data-tkdel]")) { const i = +q("[data-tkdel]").dataset.tkdel; if (confirm(`'${TD.mine[i].t}' 을(를) 지울까요?`)) { TD.mine.splice(i, 1); tixSave("mine"); } }
      else if (q("[data-tixclear]") && confirm("이 휴대폰에 저장한 티켓을 모두 지울까요?")) { TD.pack = null; TD.mine = []; await dbDo("readwrite", (s) => s.clear()); tixDraw(); }
    });
    $("#tixfile").addEventListener("change", async (e) => {
      const f = e.target.files[0]; e.target.value = ""; if (!f) return;
      try { TD.pack = await tixUnpack(f); await tixSave("pack"); } catch (x) { if (x) alert(typeof x === "string" ? x : "저장하지 못했어요. 휴대폰 저장 공간을 확인해 주세요."); }
    });
    $("#tiximg").addEventListener("change", async (e) => {
      const fs = [...e.target.files], d = $("#tixday").value; e.target.value = ""; if (!fs.length) return; const t = prompt("티켓 이름을 적어 주세요", "바티칸"); if (!t) return;
      try { const p = []; for (const f of fs) p.push({ n: `${p.length + 1}번`, full: await shrink(f) }); TD.mine.push({ t: "🎫 " + t, d: [d], m: "", p }); await tixSave("mine"); } catch (x) { alert("이 사진은 넣지 못했어요. 화면 캡처나 JPG 사진으로 해 주세요."); }
    });
    renderTix();
    if (window.indexedDB) dbDo("readonly", (s) => { const a = s.get("pack"), b = s.get("mine"); b.onsuccess = () => { TD.pack = a.result || null; TD.mine = b.result || []; }; }).then(tixDraw).catch(() => {});
  }

  // ---------------- 환율 ----------------
  const FALLBACK = { rate: 1439.74, date: "2026-12-18 기준", source: "일정표 기준 환율" };
  let fx = store.get("fx", FALLBACK);
  const fmt = (n, d = 0) => n.toLocaleString("ko-KR", { maximumFractionDigits: d });
  function fxInfo() {
    if ($(".total")) cashSum();
    $("#rateinfo").innerHTML = `1€ = <b>${fmt(fx.rate, 2)}원</b> · ${esc(fx.source)} · ${esc(fx.date)}` + (navigator.onLine ? "" : " · <b>오프라인: 마지막 저장 환율</b>");
  }
  const comma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");   // 원화는 세 자리마다 쉼표
  function fromEur() { const v = parseFloat($("#eur").value); $("#krw").value = isNaN(v) ? "" : comma(Math.round(v * fx.rate)); }
  function fromKrw() {
    const k = $("#krw"), pos = k.selectionStart == null ? k.value.length : k.selectionStart;
    const before = k.value.slice(0, pos).replace(/\D/g, "").length, raw = k.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    k.value = comma(raw);
    let i = 0, c = 0; while (i < k.value.length && c < before) { if (/\d/.test(k.value[i])) c++; i++; }
    try { k.setSelectionRange(i, i); } catch (e) {}
    const v = parseFloat(raw); $("#eur").value = isNaN(v) ? "" : (v / fx.rate).toFixed(2);
  }
  async function fetchRate(manualClick) {
    const urls = ["https://api.frankfurter.dev/v1/latest?base=EUR&symbols=KRW", "https://api.frankfurter.app/latest?from=EUR&to=KRW"];
    for (const u of urls) {
      try {
        const r = await fetch(u, { cache: "no-store" }); if (!r.ok) continue;
        const j = await r.json(); const rate = j.rates && j.rates.KRW; if (!rate) continue;
        fx = { rate, date: j.date + " 기준", source: "유럽중앙은행 기준환율" }; store.set("fx", fx); fxInfo(); fromEur(); return;
      } catch (e) {}
    }
    if (manualClick) alert("지금은 환율을 받을 수 없어요. 마지막 저장 환율로 계산합니다.");
  }
  function initFx() {
    $("#eur").addEventListener("input", fromEur); $("#krw").addEventListener("input", fromKrw);
    $("#quick").innerHTML = [1, 2, 5, 10, 20, 50, 100].map((v) => `<button data-v="${v}">€${v}</button>`).join("");
    $("#quick").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { $("#eur").value = b.dataset.v; fromEur(); }));
    $("#refresh").addEventListener("click", () => fetchRate(true));
    $("#manual").addEventListener("click", () => {
      const v = parseFloat(prompt("1유로가 몇 원인가요?", fx.rate)); if (!v || v < 100) return;
      fx = { rate: v, date: new Date().toLocaleDateString("ko-KR"), source: "직접 입력" }; store.set("fx", fx); fxInfo(); fromEur();
    });
    fxInfo(); if (navigator.onLine) fetchRate(false);
  }

  // ---------------- 가계부 (현금 + 체크카드 + 신용카드) ----------------
  const CASH = window.TRIP_CASH || {}, cash = Object.assign({ prep: [{ n: "한국에서 환전", a: "" }], e: {}, a: {}, x: {}, p: {} }, store.get("cash", {}));
  // 줄 구성이 바뀌면(예: 택시 3번 → 한 번씩) 예전 줄에 적어 둔 실제 금액은 '직접 추가한 줄'로 옮겨 잃어버리지 않게 한다
  const OLD = { "day2.taxi": "택시 (전에 적은 금액)", "day3.metro": "지하철 (전에 적은 금액)", "day4.move": "택시·버스 (전에 적은 금액)", "day5.metro": "지하철 (전에 적은 금액)", "day6.metro": "지하철 (전에 적은 금액)" };
  Object.keys(OLD).forEach((k) => { const d = k.split(".")[0]; if (cash.a[k]) (cash.x[d] = cash.x[d] || []).push({ n: OLD[k], a: cash.a[k], p: cash.p[k] || "c" }); const had = k in cash.a || k in cash.e || k in cash.p; delete cash.a[k]; delete cash.e[k]; delete cash.p[k]; if (had) store.set("cash", cash); });
  const num = (v) => { const n = parseFloat(String(v == null ? "" : v).replace(/\s/g, "").replace(",", ".")); return isNaN(n) ? 0 : n; };
  const eur = (n) => "€" + (Math.round(n * 100) / 100).toLocaleString("ko-KR", { maximumFractionDigits: 2 }), won = (n) => fmt(Math.round(n * fx.rate)) + "원";
  const cashDays = () => DAYS.filter((d) => CASH[d.id]);
  const expOf = (d, r) => { const k = d + "." + r.id; return k in cash.e ? num(cash.e[k]) : r.e; };
  // 결제 방법: "m" 현금 / "c" 체크카드(트래블카드, 기본) / "r" 신용카드. 줄의 표시를 누르면 차례로 바뀐다 (예전 기록의 "c"는 체크카드, 예전에 직접 추가한 줄은 현금)
  const payOf = (d, r) => cash.p[d + "." + r.id] || (r.c ? "m" : "c"), payX = (r) => r.p || "m";
  const sumE = (d, w) => CASH[d].reduce((s, r) => s + (!w || payOf(d, r) === w ? expOf(d, r) : 0), 0);
  const sumA = (d, w) => CASH[d].reduce((s, r) => s + (!w || payOf(d, r) === w ? num(cash.a[d + "." + r.id]) : 0), 0) + (cash.x[d] || []).reduce((s, r) => s + (!w || payX(r) === w ? num(r.a) : 0), 0);
  const PAY = { m: "💶 현금", c: "💳 체크카드", r: "💳 신용카드" }, PW = Object.keys(PAY), payBtn = (k, p) => `<button class="pay ${p}" data-pay="${k}" aria-label="결제 방법 ${PAY[p].slice(3)}, 누르면 바뀜">${PAY[p]}</button>`;
  const inp = (k, v, ph, l) => `<input type="text" inputmode="decimal" autocomplete="off" data-k="${k}" value="${esc(v == null ? "" : v)}" placeholder="${ph}" aria-label="${esc(l)}">`;
  const XB = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18"/></svg>`;
  // 챙길 지폐 (여유분 포함)
  const BILLS = window.TRIP_BILLS || {}, bval = (b) => Object.keys(b).reduce((s, k) => s + k * b[k], 0), btxt = (b) => Object.keys(b).sort((x, y) => y - x).map((k) => `€${k}×${b[k]}장`).join(" + ");
  const mustOf = (d) => CASH[d].filter((r) => r.c).reduce((s, r) => s + r.e, 0);
  function renderBills() {
    const all = {}; Object.keys(BILLS).forEach((d) => Object.keys(BILLS[d]).forEach((k) => { all[k] = (all[k] || 0) + BILLS[d][k]; })); const must = cashDays().reduce((s, d) => s + mustOf(d.id), 0);
    return `<details class="card bills" open><summary>💶 챙길 유로 <b>${eur(bval(all))}</b></summary><table><thead><tr><th>날짜</th><th>챙길 돈</th><th>지폐</th></tr></thead><tbody>` +
      cashDays().map((d) => `<tr><td>${esc(chipLabel(d))}</td><td><b>${eur(bval(BILLS[d.id]))}</b><small>필요 ${eur(mustOf(d.id))} + 여유 ${eur(bval(BILLS[d.id]) - mustOf(d.id))}</small></td><td>${btxt(BILLS[d.id])}</td></tr>`).join("") +
      `<tr><td>예비</td><td><b>${eur(bval(BILLS.spare))}</b></td><td>${btxt(BILLS.spare)}</td></tr></tbody><tfoot><tr><td>총합</td><td>${eur(bval(all))}<small>필요 ${eur(must)} + 여유 ${eur(bval(all) - must)}</small></td><td>${btxt(all)}</td></tr></tfoot></table><p class="sub">식사·택시·교통·간식·투어리스트 텍스는 카드로 내는 기준이에요. €5권이 없으면 €5×2장을 €10×1장으로 바꾸세요.</p></details>`;
  }
  function renderCash() {
    let h = renderBills() + cashDays().map((d) => `<div class="card cashday" id="c-${d.id}"><h3>${esc(d.label)}</h3><table><thead><tr><th>내역</th><th>예상 €</th><th>실제 €</th></tr></thead><tbody>` +
      CASH[d.id].map((r) => { const k = d.id + "." + r.id; return `<tr><td>${esc(r.n)}<div class="pm">${payBtn(k, payOf(d.id, r))}${r.m ? `<small>${esc(r.m)}</small>` : ""}</div></td><td>${inp("e." + k, k in cash.e ? cash.e[k] : r.e || "", "0", r.n + " 예상 금액")}</td><td>${inp("a." + k, cash.a[k], "–", r.n + " 실제 금액")}</td></tr>`; }).join("") +
      (cash.x[d.id] || []).map((r, i) => `<tr class="x"><td colspan="2"><div><button class="del" data-del="${d.id}.${i}" aria-label="이 줄 지우기">${XB}</button><input type="text" data-k="xn.${d.id}.${i}" value="${esc(r.n)}" placeholder="내역 입력" aria-label="내역">${payBtn(`x.${d.id}.${i}`, payX(r))}</div></td><td>${inp(`xa.${d.id}.${i}`, r.a, "–", "금액")}</td></tr>`).join("") +
      `</tbody><tfoot>` + PW.map((w) => [w, PAY[w]]).concat([["", "합계"]]).map(([w, n]) => `<tr class="${w ? "part" : ""}"><td>${n}</td><td data-s="e${w}.${d.id}"></td><td data-s="a${w}.${d.id}"></td></tr>`).join("") + `</tfoot></table><button class="addrow" data-add="${d.id}">＋ 줄 추가</button></div>`).join("");
    h += `<div class="card cashday"><h3>💶 준비한 현금</h3><table><tbody>` + cash.prep.map((r, i) => `<tr class="x"><td><div>${i ? `<button class="del" data-del="prep.${i}" aria-label="이 줄 지우기">${XB}</button>` : ""}<input type="text" data-k="pn.${i}" value="${esc(r.n)}" placeholder="예: 현지 ATM 인출" aria-label="준비 내역"></div></td><td>${inp("pa." + i, r.a, "–", "준비한 금액")}</td></tr>`).join("") + `</tbody></table><button class="addrow" data-add="prep">＋ 줄 추가 (ATM 인출 등)</button></div>`;
    h += `<div class="card total"><h3>전체 합계</h3><table><tbody>` + [["h", "💶 현금"], ["me", "예상"], ["prep", "준비한 금액"], ["ma", "사용한 금액"], ["left", "남은 현금"], ["h", "💳 체크카드"], ["ce", "예상"], ["ca", "사용한 금액"], ["h", "💳 신용카드"], ["re", "예상"], ["ra", "사용한 금액"], ["h", "현금 + 체크카드 + 신용카드"], ["te", "예상"], ["ta", "사용한 금액"]].map(([k, n]) => k === "h" ? `<tr class="h"><td colspan="2">${n}</td></tr>` : `<tr class="${k === "left" ? k : ""}"><td>${n}</td><td><b data-t="${k}"></b><small data-w="${k}"></small></td></tr>`).join("") + `</tbody></table><p class="sub" id="cashmsg"></p><button id="cashxls">📊 엑셀 파일로 내보내기</button><button id="cashshare">📋 글로 보내기·복사</button><p class="sub">트래블월렛·트래블로그로 낸 돈은 체크카드예요. 각 줄의 결제 표시를 누르면 현금 → 체크카드 → 신용카드 순서로 바뀝니다.</p><p class="sub">엑셀 파일을 카카오톡 ‘나와의 채팅’이나 메일로 보내면 PC에서 열 수 있어요. 여행 중에도 가끔 내보내 두면 휴대폰을 잃어버려도 기록이 남습니다.</p></div>`;
    $("#cash").innerHTML = h; cashSum();
  }
  function cashSum() {
    const T = { me: 0, prep: cash.prep.reduce((s, r) => s + num(r.a), 0), ma: 0, ce: 0, ca: 0, re: 0, ra: 0 };
    cashDays().forEach((d) => {
      PW.forEach((w) => { T[w + "e"] += sumE(d.id, w); T[w + "a"] += sumA(d.id, w); });
      PW.concat("").forEach((w) => { $(`[data-s="e${w}.${d.id}"]`).textContent = eur(sumE(d.id, w)); $(`[data-s="a${w}.${d.id}"]`).textContent = eur(sumA(d.id, w)); });
    });
    T.te = T.me + T.ce + T.re; T.ta = T.ma + T.ca + T.ra; T.left = T.prep - T.ma;
    Object.keys(T).forEach((k) => { $(`[data-t="${k}"]`).textContent = eur(T[k]); $(`[data-w="${k}"]`).textContent = "약 " + won(T[k]); });
    $(".total .left").classList.toggle("minus", T.left < 0);
    $("#cashmsg").textContent = T.prep && T.prep < T.me ? `현금 예상보다 ${eur(T.me - T.prep)} 적게 준비했어요.` : "남은 현금 = 준비한 금액 − 현금으로 쓴 금액. 카드로 쓴 돈은 빼지 않아요.";
    return T;
  }
  const cashSave = () => store.set("cash", cash);
  $("#cash").addEventListener("input", (e) => {
    const k = e.target.dataset.k; if (!k) return; const v = e.target.value, [t, a, b] = k.split(".");
    if (t === "e" || t === "a") cash[t][a + "." + b] = v; else if (t === "xn") cash.x[a][b].n = v; else if (t === "xa") cash.x[a][b].a = v; else if (t === "pn") cash.prep[a].n = v; else if (t === "pa") cash.prep[a].a = v;
    cashSave(); cashSum();
  });
  $("#cash").addEventListener("click", async (e) => {
    const add = e.target.closest("[data-add]"), del = e.target.closest("[data-del]");
    if (add) { const d = add.dataset.add, L = d === "prep" ? cash.prep : (cash.x[d] = cash.x[d] || []); L.push(d === "prep" ? { n: "", a: "" } : { n: "", a: "", p: "c" }); cashSave(); renderCash(); const q = $(`[data-k="${d === "prep" ? "pn." + (L.length - 1) : `xn.${d}.${L.length - 1}`}"]`); q.focus({ preventScroll: true }); q.scrollIntoView({ block: "center" }); }
    const pay = e.target.closest("[data-pay]");
    if (pay) { const [a, b, i] = pay.dataset.pay.split("."), p = PW[(PW.findIndex((w) => pay.classList.contains(w)) + 1) % PW.length]; if (a === "x") cash.x[b][i].p = p; else cash.p[a + "." + b] = p; cashSave(); pay.outerHTML = payBtn(pay.dataset.pay, p); cashSum(); }
    if (del) { const [d, i] = del.dataset.del.split("."), L = d === "prep" ? cash.prep : cash.x[d]; if ((L[i].n || L[i].a) && !confirm(`'${L[i].n || "이 줄"}' 줄을 지울까요?`)) return; L.splice(i, 1); cashSave(); renderCash(); }
    if (e.target.id === "cashxls") return cashExcel(e.target);
    if (e.target.id === "cashshare") {
      const T = cashSum(), t = ["여행 가계부"].concat(cashDays().map((d) => [`\n[${chipLabel(d)}] 예상 ${eur(sumE(d.id))} / 실제 ${eur(sumA(d.id))}`].concat(CASH[d.id].filter((r) => num(cash.a[d.id + "." + r.id])).map((r) => `- ${r.n}: ${eur(num(cash.a[d.id + "." + r.id]))} (${PAY[payOf(d.id, r)].slice(3)})`), (cash.x[d.id] || []).filter((r) => r.n || r.a).map((r) => `- ${r.n}: ${eur(num(r.a))} (${PAY[payX(r)].slice(3)})`)).join("\n")), [`\n현금: 준비 ${eur(T.prep)} · 사용 ${eur(T.ma)} · 남음 ${eur(T.left)}\n체크카드: 사용 ${eur(T.ca)}\n신용카드: 사용 ${eur(T.ra)}\n전체: 예상 ${eur(T.te)} · 사용 ${eur(T.ta)} (약 ${won(T.ta)})`]).join("\n");
      try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); e.target.textContent = "✅ 복사했어요"; } } catch (x) {}
    }
  });
  // 가계부 → 엑셀(.xlsx). 외부 도구 없이 휴대폰 안에서 만든다. 셀 종류: 글자 / 숫자 / {f: 수식, v: 계산값}
  function xlsx(sheets) {
    const te = new TextEncoder(), X = (s) => esc(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""), col = (i) => String.fromCharCode(65 + i), head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
    const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", pk = "http://schemas.openxmlformats.org/package/2006/";
    const cell = (c, r, i) => { if (c == null) return ""; let [v, s] = Array.isArray(c) ? c : [c, 0]; const a = `r="${col(i)}${r}" s="${s}"`; if (v == null || v === "") return `<c ${a}/>`; if (typeof v === "number") return `<c ${a}><v>${v}</v></c>`; if (v.f) return `<c ${a}><f>${X(v.f)}</f><v>${v.v}</v></c>`; return `<c ${a} t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`; };
    const F = {
      "[Content_Types].xml": `<Types xmlns="${pk}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
      "_rels/.rels": `<Relationships xmlns="${pk}relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${X(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
      "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${pk}relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId99" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
      // 서식: 0 보통 1 제목 2 머리글 3 유로 4 원 5 굵은 글자 6 굵은 유로 7 굵은 원 8 환율 9 회색 설명
      "xl/styles.xml": `<styleSheet xmlns="${main}"><numFmts count="3"><numFmt numFmtId="170" formatCode="&quot;€&quot;#,##0.00"/><numFmt numFmtId="171" formatCode="#,##0&quot;원&quot;"/><numFmt numFmtId="172" formatCode="#,##0.00&quot;원&quot;"/></numFmts><fonts count="5"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="16"/><color rgb="FF1F3F77"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font><font><sz val="10"/><color rgb="FF5B6876"/><name val="맑은 고딕"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3F77"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6ECF7"/></patternFill></fill></fills><borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FFD5DCE5"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="10">${[[0, 0, 0, 1], [0, 1, 0, 0], [0, 2, 2, 0], [170, 0, 0, 1], [171, 0, 0, 1], [0, 3, 3, 0], [170, 3, 3, 0], [171, 3, 3, 0], [172, 0, 0, 1], [0, 4, 0, 0]].map(([n, f, l, b]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${l}" borderId="${b}" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>`).join("")}</cellXfs></styleSheet>`,
    };
    sheets.forEach((s, n) => { F[`xl/worksheets/sheet${n + 1}.xml`] = `<worksheet xmlns="${main}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0">${s.freeze ? `<pane ySplit="${s.freeze}" topLeftCell="A${s.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : ""}</sheetView></sheetViews><cols>${s.w.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${s.rows.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => cell(c, i + 1, j)).join("")}</row>`).join("")}</sheetData>${s.filter ? `<autoFilter ref="${s.filter}"/>` : ""}<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`; });
    // 압축 없는 zip 묶음
    const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? ((0xedb8 << 16) | 0x8320) ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
    const now = new Date(), tm = (now.getHours() << 11) | (now.getMinutes() << 5), dt = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const le = (...p) => { const a = []; p.forEach(([v, n]) => { for (let i = 0; i < n; i++) a.push((v >>> (8 * i)) & 255); }); return new Uint8Array(a); }, parts = [], dir = []; let off = 0;
    Object.keys(F).forEach((k) => { const nm = te.encode(k), b = te.encode(head + F[k]), h = [[20, 2], [0x800, 2], [0, 2], [tm, 2], [dt, 2], [crc(b), 4], [b.length, 4], [b.length, 4], [nm.length, 2], [0, 2]], l = le([0x4b50, 2], [0x0403, 2], ...h); parts.push(l, nm, b); dir.push(le([0x4b50, 2], [0x0201, 2], [20, 2], ...h, [0, 2], [0, 2], [0, 2], [0, 4], [off, 4]), nm); off += l.length + nm.length + b.length; });
    const dl = dir.reduce((s, b) => s + b.length, 0), cnt = Object.keys(F).length;
    return new Blob([...parts, ...dir, le([0x4b50, 2], [0x0605, 2], [0, 2], [0, 2], [cnt, 2], [cnt, 2], [dl, 4], [off, 4], [0, 2])], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  function cashBook() {
    const W = { m: "현금", c: "체크카드", r: "신용카드" }, R = [["날짜", "내역", "메모", "결제", "예상 (€)", "사용 (€)", "사용 (원)"].map((h) => [h, 2])], days = cashDays(), round = (n) => Math.round(n * 100) / 100;
    const line = (d, n, m, p, e, a) => { const r = R.length + 1; R.push([chipLabel(d), n, m, W[p], [e, 3], [a === "" ? "" : num(a), 3], [{ f: `F${r}*요약!$B$3`, v: num(a) * fx.rate }, 4]]); };
    days.forEach((d) => { CASH[d.id].forEach((r) => line(d, r.n, r.m || "", payOf(d.id, r), expOf(d.id, r), cash.a[d.id + "." + r.id] || "")); (cash.x[d.id] || []).filter((r) => r.n || r.a).forEach((r) => line(d, r.n || "(이름 없음)", "직접 추가", payX(r), 0, r.a || "")); });
    const N = R.length, T = cashSum(), Q = [[["이탈리아 여행 가계부", 1]], [["3명 합계 · 내보낸 날 " + new Date().toLocaleDateString("ko-KR") + " · 환율(B3)을 고치면 원화가 모두 다시 계산됩니다", 9]], [["1유로", 5], [fx.rate, 8]], [], ["날짜", "현금 예상", "현금 사용", "체크카드 예상", "체크카드 사용", "신용카드 예상", "신용카드 사용", "전체 예상", "전체 사용", "남음(+)·초과(−)", "전체 사용 (원)"].map((h) => [h, 2])];
    days.forEach((d) => {
      const r = Q.length + 1, sf = (c, p) => `SUMIFS(내역!$${c}$2:$${c}$${N},내역!$A$2:$A$${N},$A${r},내역!$D$2:$D$${N},"${p}")`, e = sumE(d.id), a = sumA(d.id);
      Q.push([chipLabel(d), ...PW.flatMap((w) => [[{ f: sf("E", W[w]), v: round(sumE(d.id, w)) }, 3], [{ f: sf("F", W[w]), v: round(sumA(d.id, w)) }, 3]]), [{ f: `B${r}+D${r}+F${r}`, v: round(e) }, 3], [{ f: `C${r}+E${r}+G${r}`, v: round(a) }, 3], [{ f: `H${r}-I${r}`, v: round(e - a) }, 3], [{ f: `I${r}*$B$3`, v: a * fx.rate }, 4]]);
    });
    const z = Q.length, s = z + 1, tot = [T.me, T.ma, T.ce, T.ca, T.re, T.ra, T.te, T.ta, T.te - T.ta, T.ta * fx.rate];
    Q.push([["합계", 5], ...tot.map((v, i) => [{ f: `SUM(${"BCDEFGHIJK"[i]}6:${"BCDEFGHIJK"[i]}${z})`, v: i < 9 ? round(v) : v }, i < 9 ? 6 : 7])], []);
    const p0 = Q.length + 2; Q.push([["준비한 현금", 2], ["금액 (€)", 2]]); cash.prep.forEach((r) => Q.push([r.n || "(이름 없음)", [num(r.a), 3]]));
    Q.push([["현금으로 쓴 돈", 0], [{ f: `C${s}`, v: round(T.ma) }, 3]]); const u = Q.length; Q.push([["남은 현금", 5], [{ f: `SUM(B${p0}:B${u - 1})-B${u}`, v: round(T.left) }, 6]]);
    return xlsx([{ name: "요약", rows: Q, w: [20, 13, 13, 15, 15, 15, 15, 13, 13, 17, 17] }, { name: "내역", rows: R, w: [12, 44, 46, 11, 12, 12, 14], freeze: 1, filter: `A1:G${N}` }]);
  }
  async function cashExcel(btn) {
    const t = new Date(), name = `이탈리아_가계부_${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, "0")}${String(t.getDate()).padStart(2, "0")}.xlsx`, blob = cashBook(), say = (m) => { btn.textContent = m; setTimeout(() => { btn.textContent = "📊 엑셀 파일로 내보내기"; }, 4000); };
    const file = new File([blob], name, { type: blob.type });
    if (matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return say("✅ 보냈어요"); } catch (x) { if (x.name === "AbortError") return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); say("✅ 다운로드 폴더에 저장했어요");
  }
  function cashJump(id) { const c = id && $("#c-" + id); if (c) window.scrollTo(0, Math.max(0, c.getBoundingClientRect().top + scrollY - $(".top").offsetHeight - 6)); }

  // ---------------- 비상 ----------------
  function renderSos() {
    const S = window.TRIP_SOS;
    $("#sos").innerHTML = `<p class="sub">${esc(S.note)}</p><table class="sos">` +
      S.rows.map((r) => `<tr class="${r.hot ? "hot" : ""}"><td><b>${esc(r.k)}</b><br><span class="sub">${esc(r.n)}</span></td><td><a href="${r.u || "tel:" + r.t.replace(/[^+\d]/g, "")}">${esc(r.t)}</a></td></tr>`).join("") +
      `</table>` + S.cards.map((c) => `<div class="card"><h3>${esc(c.t)}</h3><p>${esc(c.b)}</p></div>`).join("");
  }

  // ---------------- 온라인/오프라인 · 서비스워커 ----------------
  function net() { const on = navigator.onLine; const p = $("#net"); p.textContent = on ? "온라인" : "오프라인"; p.className = "pill " + (on ? "on" : "off"); fxInfo(); }
  window.addEventListener("online", net); window.addEventListener("offline", net);
  let reg = null, wantUpdate = false;
  const updBtn = $("#upd"), updText = (t, back) => { updBtn.textContent = t; if (back) setTimeout(() => { updBtn.textContent = "🔄 업데이트 확인"; }, 3500); };
  $("#built").textContent = window.BUILT ? "마지막 업데이트 " + window.BUILT : "";
  async function checkUpdate(byUser) {
    if (!reg) { if (byUser) updText("이 브라우저는 지원하지 않아요", true); return; }
    if (byUser) { if (!navigator.onLine) return updText("인터넷 연결이 필요해요", true); updText("확인하는 중…"); }
    try { await reg.update(); } catch (e) { if (byUser) updText("지금은 확인할 수 없어요", true); return; }
    const w = reg.installing || reg.waiting;
    if (!byUser) return;
    if (!w) return updText("✅ 최신 버전이에요", true);
    wantUpdate = true; updText("⬇ 새 버전 받는 중…"); w.addEventListener("statechange", () => { if (w.state === "redundant") updText("받지 못했어요. 다시 눌러 주세요", true); });
  }
  updBtn.addEventListener("click", () => checkUpdate(true));
  $("#update-btn").addEventListener("click", () => location.reload());
  if ("serviceWorker" in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => { reg = r; checkUpdate(false); });
    // 막 켰거나 단추를 눌렀으면 바로 새 버전으로, 쓰던 중이면(듣기·입력) 알려 주기만 한다
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!had) return; const busy = !au.paused || !pa.paused || !big.hidden || !tk.hidden || /INPUT|TEXTAREA/.test((document.activeElement || {}).tagName);
      if (wantUpdate || (performance.now() < 15000 && !busy)) location.reload(); else $("#update").hidden = false;
    });
    navigator.serviceWorker.ready.then(offline);
  } else { $("#ready").textContent = "이 브라우저는 오프라인 저장 미지원"; }

  // 큰 파일(사진·소리·지도)은 눌렀을 때 저장. 끊겨도 이어서 받고, 바뀐 파일만 다시 받는다.
  const MCACHE = "it27-media", MEDIA = window.MEDIA || {}, mkey = (u) => new URL(`${u}?h=${MEDIA[u][0]}`, location.href).href;
  let saving = false;
  async function offline() {
    const pill = $("#ready"); if (!("caches" in window)) return;
    const c = await caches.open(MCACHE), have = new Set((await c.keys()).map((r) => r.url));
    const want = Object.keys(MEDIA), left = want.filter((u) => !have.has(mkey(u))), mb = (a) => Math.round(a.reduce((s, u) => s + MEDIA[u][1], 0) / 1e6);
    const ok = () => { pill.textContent = "✅ 오프라인 준비 완료"; pill.className = "pill on"; pill.onclick = null; };
    if (!left.length) { const keep = new Set(want.map(mkey)); for (const u of have) if (!keep.has(u)) await c.delete(u); return ok(); }
    const start = async () => {
      if (saving) return; saving = true; store.set("save", 1); pill.onclick = null; pill.className = "pill";
      const total = mb(want); let fail = 0; const q = left.slice(), rest = new Set(left);
      const work = async () => { for (let u; (u = q.shift());) { try { const r = await fetch(mkey(u), { cache: "no-store" }); if (!r.ok) throw 0; await c.put(mkey(u), r); rest.delete(u); } catch (e) { fail++; } pill.textContent = `⬇ 저장 중 ${total - mb([...rest])}/${total}MB`; } };
      await Promise.all([work(), work(), work(), work()]); saving = false;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      if (fail) { pill.textContent = `⚠ ${fail}개 남음 — 눌러서 이어 받기`; pill.className = "pill off"; pill.onclick = start; } else offline();
    };
    pill.textContent = `⬇ 오프라인 저장 (${mb(left)}MB, 와이파이에서)`; pill.className = "pill btn"; pill.onclick = start;
    if (store.get("save", 0) && navigator.onLine) start();
  }

  // ---------------- 시작 ----------------
  const topH = () => document.documentElement.style.setProperty("--top", $(".top").offsetHeight + "px"); topH();
  if (window.ResizeObserver) new ResizeObserver(topH).observe($(".top"));
  const moved = () => document.body.classList.toggle("moved", scrollY > 60); addEventListener("scroll", moved, { passive: true });
  syncToday();
  renderDay(store.get("day", DAYS[0].id));
  renderSpeeds(); renderGuide(); initTalk(); initTix(); renderCash(); initFx(); renderSos(); net();
  show(store.get("view", "days"));
})();
