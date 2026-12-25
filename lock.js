/* 배포판 전용: 질문(여러 개 중 아무거나)의 정답으로 일정 자료를 풀고 앱을 시작한다. 정답은 이 휴대폰에만 저장된다. */
(async function () {
  "use strict";
  const KEY = "it27.code", E = window.TRIP_ENC, W = E.w || [], un = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  const norm = (s) => (s || "").normalize("NFC").toLowerCase().replace(/[^가-힣a-z0-9]/g, "");
  const load = () => { try { const v = localStorage.getItem(KEY) || ""; if (!v) return null; if (v[0] === "{") return JSON.parse(v); return { i: 0, a: v }; } catch (e) { return null; } };
  // 질문 i 의 정답 a 로 자료 열쇠를 꺼낸다 (틀리면 오류)
  async function unwrap(i, a) {
    const w = W[i], k0 = await crypto.subtle.importKey("raw", new TextEncoder().encode(a), "PBKDF2", false, ["deriveKey"]);
    const wk = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: un(w.salt), iterations: E.n }, k0, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(w.iv) }, wk, un(w.ct));
    return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
  }
  window.TRIP_CHECK = async (i, a) => { try { await unwrap(i, norm(a)); return true; } catch (e) { return false; } };   // 티켓 보기 때 씀
  async function open(i, a) {
    const k = await unwrap(i, a);
    const js = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(E.iv) }, k, un(E.ct)));
    try { localStorage.setItem(KEY, JSON.stringify({ i, a })); } catch (e) {}
    const run = (f) => { const s = document.createElement("script"); f(s); document.body.appendChild(s); };
    window.TRIP_KEY = k;                                  // 전체 일정표(plan/plan.bin)·식당 페이지를 열 때 씀
    run((s) => { s.textContent = js; });
    try { localStorage.setItem("it27.title", JSON.stringify(window.TRIP_TITLE)); } catch (e) {}
    document.title = document.querySelector("h1").textContent = window.TRIP_TITLE;
    document.getElementById("lock").remove(); document.body.classList.remove("locked");
    run((s) => { s.src = "app.js"; });
  }
  if (location.hash) history.replaceState(null, "", location.pathname);
  const saved = load(); if (saved && W[saved.i]) { try { return await open(saved.i, saved.a); } catch (e) {} }
  const L = document.getElementById("lock"), Q = document.getElementById("lockq"), inp = L.querySelector("input");
  let qi = Math.floor(Math.random() * W.length);
  const showQ = () => { Q.textContent = W[qi].q; inp.value = ""; L.querySelector("b").textContent = ""; };
  showQ(); L.hidden = false;
  document.getElementById("lockn").addEventListener("click", (e) => { e.preventDefault(); if (W.length > 1) { qi = (qi + 1 + Math.floor(Math.random() * (W.length - 1))) % W.length; showQ(); inp.focus(); } });
  L.addEventListener("submit", async (e) => {
    e.preventDefault(); const b = L.querySelector("b"), go = L.querySelector("button"); if (go.disabled) return; b.textContent = ""; go.disabled = true; go.textContent = "여는 중…";
    try { await open(qi, norm(inp.value)); } catch (x) { b.textContent = "정답이 아니에요. 다시 입력해 주세요."; go.disabled = false; go.textContent = "열기"; }
  });
})();
