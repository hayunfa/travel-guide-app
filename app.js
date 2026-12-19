(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem("it27." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("it27." + k, JSON.stringify(v)); } catch (e) {} },
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------------- 탭 전환 ----------------
  const views = ["days", "map", "guide", "talk", "cash", "fx", "sos"];
  function show(v) {
    views.forEach((x) => { $("#v-" + x).hidden = x !== v; });
    document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    store.set("view", v);
    if (v === "map") initMap();
    window.scrollTo(0, 0);
    if (v === "cash") cashJump(store.get("cday", ""));
  }
  document.querySelectorAll(".tabbar button").forEach((b) => b.addEventListener("click", () => show(b.dataset.v)));

  // ---------------- 일정 ----------------
  const DAYS = window.TRIP_DAYS || [];
  const DATES = DAYS.map((d) => (/(\d+\/\d+)/.exec(d.label) || [])[1]);   // "월/일"
  function todayId() { const t = new Date(), i = DATES.indexOf((t.getMonth() + 1) + "/" + t.getDate()); return i >= 0 ? DAYS[i].id : null; }
  // 여행 날짜가 되면 일정·지도·가이드·가계부 탭을 모두 그날로 맞춘다 (그 뒤 직접 고른 탭은 그대로 둠)
  let lastToday = null;
  function syncToday() { const t = todayId(); if (!t || t === lastToday) return false; lastToday = t; ["day", "mapday", "gday", "cday"].forEach((k) => store.set(k, t)); return true; }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return; checkUpdate(false);
    if (say.hidden && box.hidden && big.hidden && syncToday()) { renderDay(store.get("day")); if (map) renderMapDay(store.get("mapday")); renderGuide(); if (!$("#v-cash").hidden) cashJump(store.get("cday")); }
  });
  function chipLabel(d) { return d.label.replace(/^DAY \d+ · /, ""); }
  function renderDayTabs(target, cur, onPick, list = DAYS) {
    target.innerHTML = list.map((d) => `<button data-id="${d.id}" class="${d.id === cur ? "on" : ""}">${esc(chipLabel(d))}</button>`).join("");
    target.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => onPick(b.dataset.id)));
    const on = target.querySelector(".on"); if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  }
  function renderDay(id) {
    store.set("day", id);
    const d = DAYS.find((x) => x.id === id) || DAYS[0];
    renderDayTabs($("#daytabs"), d.id, renderDay);
    const verKey = "ver." + d.id; let vi = store.get(verKey, 0); if (!d.versions[vi]) vi = 0;
    let h = `<div class="dayhead"><h2>${esc(d.label)}</h2><p>${esc(d.title)}</p></div>`;
    if (d.versions.length > 1) {
      h += `<div class="seg" id="vers">` + d.versions.map((v, i) => `<button data-i="${i}" class="${i === vi ? "on" : ""}">${esc(v.label)}</button>`).join("") + `</div>`;
    }
    h += `<ul class="tl">${d.versions[vi].html}</ul>`;
    if (d.rain) h += `<details class="rain"><summary>${esc(d.rain.title)}</summary>${d.rain.html}</details>`;
    h += `<p class="sub">🗺️ <a href="#" id="tomap">${d.versions.length > 1 ? esc(d.versions[vi].label) + " " : ""}지도 보기</a></p>`;
    $("#day").innerHTML = h;
    const vers = $("#vers");
    if (vers) vers.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { store.set(verKey, +b.dataset.i); renderDay(d.id); }));
    $("#tomap").addEventListener("click", (e) => { e.preventDefault(); store.set("mapday", d.id); show("map"); renderMapDay(d.id); });
    if (!(window.TRIP_PLACES || {})[d.id]) $("#tomap").parentNode.remove();
  }
  // ---------------- 사진 크게 보기(팝업) ----------------
  const box = $("#box");
  function openPhoto(src, cap) {
    const im = $("#box-img"); im.classList.remove("zoom"); im.src = src; im.alt = cap;
    $("#box-cap").innerHTML = esc(cap);
    box.hidden = false; document.body.style.overflow = "hidden";
    history.pushState({ box: 1 }, "");            // 휴대폰 '뒤로' 버튼으로도 닫히게
  }
  // 팝업 공통: 닫기 단추·바깥 누르기·Esc·휴대폰 '뒤로' 모두 같은 길로 닫힌다
  function hideAll() { box.hidden = true; say.hidden = true; big.hidden = true; document.body.style.overflow = ""; stopSay(); }
  function closePop() { if (box.hidden && say.hidden && big.hidden) return; hideAll(); if (history.state && history.state.box) history.back(); }
  window.addEventListener("popstate", hideAll);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
  box.addEventListener("click", (e) => { if (e.target.id === "box-img") e.target.classList.toggle("zoom"); else if (!e.target.closest("#box-cap")) closePop(); });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a.ph"); if (a) { e.preventDefault(); openPhoto(`img/w_${a.dataset.p}.jpg`, (window.TRIP_WAY || {})[a.dataset.p] || ""); }
  });

  // ---------------- 지도 (한글 이름 · 세 도시는 앱에 저장된 지도) ----------------
  let map, marks = [], me;
  const PL = window.TRIP_PLACES || {};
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
  function renderMapDay(id) {
    if (!PL[id]) id = DAYS.findIndex((d) => d.id === id) > 5 ? "day6" : "day1";
    store.set("mapday", id);
    renderDayTabs($("#maptabs"), id, renderMapDay, DAYS.filter((d) => PL[d.id]));
    const P = PL[id], key = (P.opt ? "mapopt." : "ver.") + id; let vi = store.get(key, 0); if (!P.versions[vi]) vi = 0;
    const V = P.versions[vi];
    $("#mapvers").innerHTML = P.versions.length > 1 ? P.versions.map((v, i) => `<button data-i="${i}" class="${i === vi ? "on" : ""}">${esc(v.label)}</button>`).join("") : "";
    $("#mapvers").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { store.set(key, +b.dataset.i); renderMapDay(id); if (!P.opt && store.get("day") === id) renderDay(id); }));
    // 구역 버튼 (하루에 두 도시를 다니는 날)
    const regs = [...new Set(V.points.map((p) => p.r))], cnt = (r) => V.points.filter((p) => p.r === r).length;
    const main = { day1: null, day4: "피렌체", day6: "밀라노" }[id]; let cur = main === undefined ? regs.slice().sort((a, b) => cnt(b) - cnt(a))[0] : main;
    const drawRegs = () => {
      $("#mapregs").innerHTML = regs.length > 1 ? [...regs, null].map((r) => `<button data-r="${r || ""}" class="${r === cur ? "on" : ""}">${r || "전체"}</button>`).join("") : "";
      $("#mapregs").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { cur = b.dataset.r || null; drawRegs(); fit(V.points.filter((p) => !cur || p.r === cur)); }));
    };
    drawRegs();
    $("#maplist").innerHTML = V.points.map((p, i) => `<li data-i="${i}"><span><span class="num" style="background:${V.color}">${p.n}</span>${p.t ? `<b>${p.t}</b> ` : ""}${esc(p.name)}${photoOf(p.name)}</span><a href="${gdir(p.ll)}" target="_blank" rel="noopener">길찾기 ↗</a></li>`).join("");
    if (!map) return;
    marks.forEach((m) => m.remove()); marks = [];
    const by = new Map(); V.points.forEach((p) => { const k = p.ll.join(); by.has(k) ? by.get(k).push(p) : by.set(k, [p]); });   // 같은 곳을 여러 번 들르면 번호를 합침
    by.forEach((ps) => {
      const p = ps[0], el = document.createElement("div"); el.className = "mk";
      el.innerHTML = `<span style="background:${V.color}">${ps.map((x) => x.n).join("·")}</span><em>${esc(p.name.replace(/ \(.*$/, ""))}</em>`;
      const pop = new maplibregl.Popup({ offset: 16, maxWidth: "260px" }).setHTML(`<b>${esc(p.name)}</b>${ps.map((x) => `<br>${x.t} ${esc(x.d)}`).join("")}<br>${photoOf(p.name)} <a href="${gdir(p.ll)}" target="_blank" rel="noopener">구글 지도 길찾기</a>`);
      marks.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([p.ll[1], p.ll[0]]).setPopup(pop).addTo(map));
    });
    line = { pts: V.line, color: V.color }; drawLine();
    fit(V.points.filter((p) => !cur || p.r === cur));
    $("#maplist").querySelectorAll("li").forEach((li) => li.addEventListener("click", (e) => { if (e.target.closest("a")) return; const p = V.points[+li.dataset.i]; map.easeTo({ center: [p.ll[1], p.ll[0]], zoom: 16.5 }); $("#map").scrollIntoView({ block: "center", behavior: "smooth" }); }));
  }

  // ---------------- 가이드: 사진만 보이고, 누르면 흰 반투명 팝업에 글 + 음성 ----------------
  const SPEEDS = [0.8, 1.0, 1.2, 1.5, 1.8, 2.0];
  let speed = store.get("speed", 1.0), item = null;
  const say = $("#say"), au = new Audio(), G = window.TRIP_GUIDE || [];
  au.preservesPitch = au.webkitPreservesPitch = au.mozPreservesPitch = true;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const mark = () => { $("#say-p").textContent = au.error ? "⚠ 소리 없음" : au.ended ? "▶ 다시 듣기" : au.paused ? "▶ 듣기" : "⏸ 멈춤"; };
  const tick = () => { const d = au.duration || (item && item.sec) || 0; $("#say-bar").value = d ? au.currentTime / d * 1000 : 0; $("#say-time").textContent = d ? `${mmss(au.currentTime)} / ${mmss(d)}` : ""; };
  ["play", "pause", "ended", "error"].forEach((n) => au.addEventListener(n, mark));
  ["timeupdate", "loadedmetadata"].forEach((n) => au.addEventListener(n, tick));
  const play = () => { au.playbackRate = au.defaultPlaybackRate = speed; au.play().catch(mark); };
  function stopSay() { if (!au.paused) au.pause(); item = null; }
  function openSay(it) {
    pa.pause(); lit(""); item = it; $("#say-t").textContent = it.title; $("#say-s").textContent = it.sub;
    $("#say-b").innerHTML = (it.away ? `<p class="awaybox">⚠ ${esc(it.away)}</p>` : "") + (it.room ? `<p class="roomline">📍 ${esc(it.room)}</p>` : "") + `<div class="txt">${esc(it.text)}</div><p class="src">근거: ${esc(it.src)}</p>` +
      (it.pro ? `<div class="pro"><h4>🎓 전공자의 설명</h4><div class="txt">${esc(it.pro)}</div><p class="src">근거: ${esc(it.prosrc)}</p></div>` : "");
    say.hidden = false; $("#say-b").scrollTop = 0; document.body.style.overflow = "hidden"; history.pushState({ box: 1 }, "");
    au.src = `audio/${it.id}.mp3`; tick(); play(); mark();
  }
  $("#say-p").addEventListener("click", () => { if (au.paused) play(); else au.pause(); });
  $("#say-bar").addEventListener("input", (e) => { if (au.duration) au.currentTime = e.target.value / 1000 * au.duration; });
  say.addEventListener("click", (e) => { if (e.target === say || e.target.closest("#say-x")) closePop(); });
  function renderSpeeds() {
    $(".saysp").innerHTML = SPEEDS.map((s) => `<button data-s="${s}" class="${s === speed ? "on" : ""}">${s.toFixed(1)}×</button>`).join("");
    $(".saysp").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { speed = +b.dataset.s; store.set("speed", speed); renderSpeeds(); au.playbackRate = au.defaultPlaybackRate = speed; }));
  }
  function renderGuide() {
    const of = (d) => G.filter((m) => m.day.startsWith(chipLabel(d))), days = DAYS.filter((d) => of(d).length);
    let cur = store.get("gday", ""), i = DAYS.findIndex((d) => d.id === cur); if (!days.some((d) => d.id === cur)) cur = (i > 0 ? days[days.length - 1] : days[0]).id;
    renderDayTabs($("#guidetabs"), cur, (id) => { store.set("gday", id); renderGuide(); window.scrollTo(0, 0); }, days);
    const list = of(DAYS.find((d) => d.id === cur)), open = list.length === 1 ? list[0].id : store.get("gopen", ""); let h = "";
    list.forEach((m) => {
      const total = m.items.reduce((a, i) => a + (i.sec || 0), 0);
      h += `<details class="card gsec" data-id="${m.id}" ${m.id === open ? "open" : ""}><summary><b>${esc(m.name)}</b><span class="sub">${esc(m.day.slice(7).trim())} · ${m.items.length}개 · ${Math.round(total / 60)}분</span></summary><p>${esc(m.intro)}</p>` +
        m.items.map((it, i) => `<button class="shot${it.away ? " gone" : ""}" data-g="${it.id}" aria-label="${esc(it.title)} 듣기"><img loading="lazy" src="${it.img}" alt="">${it.away ? `<span class="room away">⚠ 여기 없을 수 있어요 · 눌러서 확인</span>` : it.room ? `<span class="room">📍 ${esc(it.room)}</span>` : ""}<span class="hear">▶ 듣기</span><span class="cap">${i + 1}. ${esc(it.title)}</span></button>`).join("") + `</details>`;
    });
    $("#guide").innerHTML = h + `<p class="sub">바티칸은 한국어 투어를 들으므로 뺐습니다. 글은 각 해설 끝에 적은 자료를 바탕으로 AI가 정리했습니다. 전공자의 설명은 원문을 그대로 옮긴 것이 아니라 우리말로 간추린 것입니다. '전해진다'고 한 일화는 사실로 확인된 것이 아닙니다.</p>`;
    $("#guide").querySelectorAll("details.gsec").forEach((d) => d.addEventListener("toggle", () => { if (d.open) store.set("gopen", d.dataset.id); else if (store.get("gopen") === d.dataset.id) store.set("gopen", ""); }));
    const by = {}; G.forEach((m) => m.items.forEach((it) => { by[it.id] = it; }));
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
    $("#talklist").innerHTML = `<p class="sub">${esc(T.tip)}<br>문장을 누르면 소리가 나고, 🐢는 천천히, 🔍는 상대에게 크게 보여 줍니다.</p>` + T.groups.map((g) => `<h3 class="talkg">${esc(g.name)}</h3>` + g.items.map((p) => `<div class="ph1${p.hear ? " them" : ""}" data-p="${p.id}"><button class="go"><b>${esc(p.ko)}</b><i lang="it">${esc(p.it)}</i><small>${esc(p.pr)}</small></button><button class="sq" data-slow aria-label="천천히 듣기">🐢</button><button class="sq" data-big aria-label="크게 보여 주기">🔍</button></div>`).join("")).join("");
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

  // ---------------- 환율 ----------------
  const FALLBACK = { rate: 1500, date: "계획표 기준", source: "기본값(1€=1,500원)" };
  let fx = store.get("fx", FALLBACK);
  const fmt = (n, d = 0) => n.toLocaleString("ko-KR", { maximumFractionDigits: d });
  function fxInfo() {
    if ($(".total")) cashSum();
    $("#rateinfo").innerHTML = `1€ = <b>${fmt(fx.rate, 2)}원</b> · ${esc(fx.source)} · ${esc(fx.date)}` + (navigator.onLine ? "" : " · <b>오프라인: 마지막 저장 환율</b>");
  }
  function fromEur() { const v = parseFloat($("#eur").value); $("#krw").value = isNaN(v) ? "" : Math.round(v * fx.rate); }
  function fromKrw() { const v = parseFloat($("#krw").value); $("#eur").value = isNaN(v) ? "" : (v / fx.rate).toFixed(2); }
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

  // ---------------- 현금 가계부 ----------------
  const CASH = window.TRIP_CASH || {}, cash = Object.assign({ prep: [{ n: "한국에서 환전", a: "" }], e: {}, a: {}, x: {} }, store.get("cash", {}));
  const num = (v) => { const n = parseFloat(String(v == null ? "" : v).replace(/\s/g, "").replace(",", ".")); return isNaN(n) ? 0 : n; };
  const eur = (n) => "€" + (Math.round(n * 100) / 100).toLocaleString("ko-KR", { maximumFractionDigits: 2 }), won = (n) => fmt(Math.round(n * fx.rate)) + "원";
  const cashDays = () => DAYS.filter((d) => CASH[d.id]);
  const expOf = (d, r) => { const k = d + "." + r.id; return k in cash.e ? num(cash.e[k]) : r.e; };
  const sumE = (d) => CASH[d].reduce((s, r) => s + expOf(d, r), 0), sumA = (d) => CASH[d].reduce((s, r) => s + num(cash.a[d + "." + r.id]), 0) + (cash.x[d] || []).reduce((s, r) => s + num(r.a), 0);
  const inp = (k, v, ph, l) => `<input type="text" inputmode="decimal" autocomplete="off" data-k="${k}" value="${esc(v == null ? "" : v)}" placeholder="${ph}" aria-label="${esc(l)}">`;
  const XB = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18"/></svg>`;
  function renderCash() {
    let h = cashDays().map((d) => `<div class="card cashday" id="c-${d.id}"><h3>${esc(d.label)}</h3><table><thead><tr><th>내역</th><th>예상 €</th><th>실제 €</th></tr></thead><tbody>` +
      CASH[d.id].map((r) => { const k = d.id + "." + r.id; return `<tr><td>${esc(r.n)}${r.m ? `<small>${esc(r.m)}</small>` : ""}</td><td>${inp("e." + k, k in cash.e ? cash.e[k] : r.e || "", "0", r.n + " 예상 금액")}</td><td>${inp("a." + k, cash.a[k], "–", r.n + " 실제 금액")}</td></tr>`; }).join("") +
      (cash.x[d.id] || []).map((r, i) => `<tr class="x"><td colspan="2"><div><button class="del" data-del="${d.id}.${i}" aria-label="이 줄 지우기">${XB}</button><input type="text" data-k="xn.${d.id}.${i}" value="${esc(r.n)}" placeholder="내역 입력" aria-label="내역"></div></td><td>${inp(`xa.${d.id}.${i}`, r.a, "–", "금액")}</td></tr>`).join("") +
      `</tbody><tfoot><tr><td>합계</td><td data-s="e.${d.id}"></td><td data-s="a.${d.id}"></td></tr></tfoot></table><button class="addrow" data-add="${d.id}">＋ 줄 추가</button></div>`).join("");
    h += `<div class="card cashday"><h3>💶 준비한 현금</h3><table><tbody>` + cash.prep.map((r, i) => `<tr class="x"><td><div>${i ? `<button class="del" data-del="prep.${i}" aria-label="이 줄 지우기">${XB}</button>` : ""}<input type="text" data-k="pn.${i}" value="${esc(r.n)}" placeholder="예: 현지 ATM 인출" aria-label="준비 내역"></div></td><td>${inp("pa." + i, r.a, "–", "준비한 금액")}</td></tr>`).join("") + `</tbody></table><button class="addrow" data-add="prep">＋ 줄 추가 (ATM 인출 등)</button></div>`;
    h += `<div class="card total"><h3>전체 합계</h3><table><tbody>` + [["need", "필요한 금액 (예상)"], ["prep", "준비한 금액"], ["used", "사용한 금액"], ["left", "남은 금액"]].map(([k, n]) => `<tr class="${k}"><td>${n}</td><td><b data-t="${k}"></b><small data-w="${k}"></small></td></tr>`).join("") + `</tbody></table><p class="sub" id="cashmsg"></p><button id="cashshare">📋 가계부 내용 보내기·복사</button></div>`;
    $("#cash").innerHTML = h; cashTabs(); cashSum();
  }
  function cashSum() {
    const T = { need: 0, prep: cash.prep.reduce((s, r) => s + num(r.a), 0), used: 0 };
    cashDays().forEach((d) => { const e = sumE(d.id), a = sumA(d.id); T.need += e; T.used += a; $(`[data-s="e.${d.id}"]`).textContent = eur(e); $(`[data-s="a.${d.id}"]`).textContent = eur(a); });
    T.left = T.prep - T.used;
    Object.keys(T).forEach((k) => { $(`[data-t="${k}"]`).textContent = eur(T[k]); $(`[data-w="${k}"]`).textContent = "약 " + won(T[k]); });
    $(".total .left").classList.toggle("minus", T.left < 0);
    $("#cashmsg").textContent = T.prep && T.prep < T.need ? `준비한 현금이 예상보다 ${eur(T.need - T.prep)} 적어요. '카드도 됨' 항목은 카드로 내면 됩니다.` : "남은 금액 = 준비한 금액 − 사용한 금액";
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
    if (add) { const d = add.dataset.add, L = d === "prep" ? cash.prep : (cash.x[d] = cash.x[d] || []); L.push({ n: "", a: "" }); cashSave(); renderCash(); const q = $(`[data-k="${d === "prep" ? "pn." + (L.length - 1) : `xn.${d}.${L.length - 1}`}"]`); q.focus({ preventScroll: true }); q.scrollIntoView({ block: "center" }); }
    if (del) { const [d, i] = del.dataset.del.split("."), L = d === "prep" ? cash.prep : cash.x[d]; if ((L[i].n || L[i].a) && !confirm(`'${L[i].n || "이 줄"}' 줄을 지울까요?`)) return; L.splice(i, 1); cashSave(); renderCash(); }
    if (e.target.id === "cashshare") {
      const T = cashSum(), t = ["현금 가계부"].concat(cashDays().map((d) => [`\n[${chipLabel(d)}] 예상 ${eur(sumE(d.id))} / 실제 ${eur(sumA(d.id))}`].concat(CASH[d.id].filter((r) => num(cash.a[d.id + "." + r.id])).map((r) => `- ${r.n}: ${eur(num(cash.a[d.id + "." + r.id]))}`), (cash.x[d.id] || []).filter((r) => r.n || r.a).map((r) => `- ${r.n}: ${eur(num(r.a))}`)).join("\n")), [`\n필요 ${eur(T.need)} · 준비 ${eur(T.prep)} · 사용 ${eur(T.used)} · 남음 ${eur(T.left)}`]).join("\n");
      try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); e.target.textContent = "✅ 복사했어요"; } } catch (x) {}
    }
  });
  const cashTabs = () => renderDayTabs($("#cashtabs"), store.get("cday", ""), (id) => { store.set("cday", id); cashJump(id); }, cashDays());
  function cashJump(id) { cashTabs(); const c = id && $("#c-" + id); if (c) window.scrollTo(0, Math.max(0, c.getBoundingClientRect().top + scrollY - $(".top").offsetHeight - $("#cashtabs").offsetHeight - 6)); }

  // ---------------- 비상 ----------------
  function renderSos() {
    const S = window.TRIP_SOS;
    $("#sos").innerHTML = `<p class="sub">${esc(S.note)}</p><table class="sos">` +
      S.rows.map((r) => `<tr class="${r.hot ? "hot" : ""}"><td><b>${esc(r.k)}</b><br><span class="sub">${esc(r.n)}</span></td><td><a href="tel:${r.t.replace(/[^+\d]/g, "")}">${esc(r.t)}</a></td></tr>`).join("") +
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
      if (!had) return; const busy = !au.paused || !pa.paused || !big.hidden || /INPUT|TEXTAREA/.test((document.activeElement || {}).tagName);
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
  syncToday();
  renderDay(store.get("day", DAYS[0].id));
  renderSpeeds(); renderGuide(); initTalk(); renderCash(); initFx(); renderSos(); net();
  show(store.get("view", "days"));
})();
