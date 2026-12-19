/* 배포판 전용: 접속 코드로 일정 자료를 풀고 앱을 시작한다. 코드는 이 휴대폰에만 저장된다. */
(async function () {
  "use strict";
  const KEY = "it27.code", E = window.TRIP_ENC, un = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const load = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  async function open(code) {
    const k0 = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
    const k = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: un(E.salt), iterations: E.n }, k0, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const js = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(E.iv) }, k, un(E.ct)));
    try { localStorage.setItem(KEY, code); } catch (e) {}
    const run = (f) => { const s = document.createElement("script"); f(s); document.body.appendChild(s); };
    run((s) => { s.textContent = js; });
    try { localStorage.setItem("it27.title", JSON.stringify(window.TRIP_TITLE)); } catch (e) {}
    document.title = document.querySelector("h1").textContent = window.TRIP_TITLE;
    document.getElementById("lock").remove(); document.body.classList.remove("locked");
    run((s) => { s.src = "app.js"; });
  }
  const m = /[#&]k=([\w-]+)/.exec(location.hash);
  if (m) history.replaceState(null, "", location.pathname);
  for (const c of [m && norm(m[1]), load()]) if (c) { try { return await open(c); } catch (e) {} }
  const L = document.getElementById("lock"); L.hidden = false;
  L.addEventListener("submit", async (e) => {
    e.preventDefault(); const b = L.querySelector("b");
    try { await open(norm(L.querySelector("input").value)); } catch (x) { b.textContent = "코드가 맞지 않아요. 다시 확인해 주세요."; }
  });
})();
