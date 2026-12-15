// 뉴메타 연구소: 챔피언 선택 → 새 룬·아이템·스킬 선마 제안 카드
const D = JSON.parse(document.getElementById("data").textContent);
const app = document.getElementById("app");
const ROLES = [["", "전체"], ["TOP", "탑"], ["JUNGLE", "정글"], ["MIDDLE", "미드"], ["BOTTOM", "원딜"], ["SUPPORT", "서폿"]];
const TYPE = { rune: "룬", item: "아이템", skill: "스킬 선마" };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const list = Object.entries(D.champions).map(([k, c]) => ({ k, ...c })).sort((a, b) => a.name.localeCompare(b.name, "ko"));
let q = "", roleF = "";

function home() {
  app.innerHTML = `
    <h1>뉴메타 연구소</h1>
    <p class="lead">챔피언을 고르면 지금 메타 빌드와 비교해서 시도해 볼 만한 <b>룬 · 아이템 · 스킬 선마</b>를 숫자와 함께 보여 줍니다.</p>
    <input type="search" id="q" placeholder="챔피언 이름 검색 (예: 티모, 가렌)" value="${esc(q)}">
    <div class="chips" id="roles">${ROLES.map(([r, n]) => `<button class="chip${r === roleF ? " on" : ""}" data-r="${r}">${n}</button>`).join("")}</div>
    <div class="grid" id="grid"></div>
    ${method()}`;
  const qi = document.getElementById("q");
  qi.oninput = () => { q = qi.value.trim(); grid(); };
  document.getElementById("roles").onclick = e => {
    const b = e.target.closest(".chip"); if (!b) return;
    roleF = b.dataset.r; home(); document.getElementById("q").focus();
  };
  grid();
}

function grid() {
  const g = document.getElementById("grid");
  const rows = list.filter(c => (!q || c.name.includes(q) || c.k.toLowerCase().includes(q.toLowerCase())) && (!roleF || c.roles.some(r => r.role === roleF)));
  g.innerHTML = rows.length ? rows.map(c => {
    const n = c.roles.reduce((s, r) => s + r.suggestions.length, 0);
    return `<button class="champ" data-k="${c.k}"><b>${esc(c.name)}</b><small>${c.roles.map(r => r.role_ko).join(" · ")} · 제안 ${n}개</small></button>`;
  }).join("") : `<div class="empty">찾는 챔피언이 없습니다.</div>`;
  g.onclick = e => { const b = e.target.closest(".champ"); if (b) location.hash = b.dataset.k + (roleF ? "/" + roleF : ""); };
}

function fmt(v, unit) {
  if (unit === "초") return v >= 25 ? "못 잡음" : v.toFixed(1) + "초";
  if (unit === "배") return v.toFixed(2) + "배";
  if (unit === "유닛/초") return (v > 0 ? "+" : "") + v;
  return Math.round(v).toLocaleString();
}

function card(s) {
  const unit = s.rows[0] && s.rows[0].unit;
  const gold = s.gold != null ? `<span class="verdict">골드 ${s.gold > 0 ? "+" : ""}${s.gold}</span>` : "";
  return `<div class="card ${s.type}">
    <div class="top"><span class="badge">${TYPE[s.type]}</span><span class="verdict${s.all_better ? " all" : ""}">${esc(s.verdict)}</span>${gold}</div>
    <h4>${esc(s.title)}</h4>
    <ul>${s.why.map(w => `<li>${esc(w)}</li>`).join("")}</ul>
    <div class="metric">${esc(s.metric)}</div>
    <table><tr><th>상대</th><th>지금 메타</th><th>바꾸면</th><th>변화</th></tr>
    ${s.rows.map(r => {
      const ch = r.pct != null ? (r.pct > 0 ? "+" : "") + r.pct + "%" : (r.new - r.base > 0 ? "+" : "") + (r.new - r.base);
      return `<tr><td>${esc(r.target)}</td><td>${fmt(r.base, unit)}</td><td class="${r.better ? "up" : (r.new === r.base ? "" : "down")}">${fmt(r.new, unit)}</td><td class="${r.better ? "up" : (r.new === r.base ? "" : "down")}">${ch}</td></tr>`;
    }).join("")}</table>
  </div>`;
}

function champ(k, role) {
  const c = D.champions[k];
  if (!c) { location.hash = ""; return; }
  const r = c.roles.find(x => x.role === role) || c.roles[0];
  const m = r.meta;
  app.innerHTML = `
    <button class="back" id="back">← 챔피언 목록</button>
    <div class="head"><h2>${esc(c.name)}</h2><span class="note">${esc(k)}</span></div>
    <div class="tabs">${c.roles.map(x => `<button class="chip${x.role === r.role ? " on" : ""}" data-r="${x.role}">${x.role_ko} · ${x.games.toLocaleString()}판 · 승률 ${x.wr}%</button>`).join("")}</div>
    <div class="box"><h3>지금 메타 (${esc(D.source)})</h3>
      <dl class="kv">
        <dt>룬 핵심</dt><dd>${esc(m.keystone)}</dd>
        <dt>핵심 템</dt><dd>${m.items.map(esc).join(" → ")}</dd>
        ${m.options.length ? `<dt>후속 템</dt><dd>${m.options.map(esc).join(", ")}</dd>` : ""}
        <dt>스킬 선마</dt><dd>${m.order.split("").join(" → ")}</dd>
        <dt>시작 템</dt><dd>${m.start.map(esc).join(", ")}</dd>
      </dl></div>
    <h3 style="margin:22px 0 0">시도해 볼 만한 변화 ${r.suggestions.length}개</h3>
    ${r.suggestions.length ? r.suggestions.map(card).join("") : `<div class="empty">계산상 메타보다 확실히 나은 변화를 찾지 못했습니다. 지금 메타가 이 챔피언에 잘 맞는다는 뜻일 수 있습니다.</div>`}
    ${r.notes.length || r.kit !== "hand" ? `<p class="note">${r.notes.map(esc).join(" ")}</p>` : ""}
    ${method()}`;
  document.getElementById("back").onclick = () => { location.hash = ""; };
  app.querySelector(".tabs").onclick = e => { const b = e.target.closest(".chip"); if (b) location.hash = k + "/" + b.dataset.r; };
  window.scrollTo(0, 0);
}

function method() {
  return `<details><summary>어떻게 계산했나요?</summary>
    <p>현재 메타는 ${esc(D.source)} 통계의 가장 많이 쓰는 룬·아이템·스킬 순서입니다. 패치 ${esc(D.riot_patch)} (Data Dragon ${esc(D.patch)}).</p>
    <p>제안은 네 가지 상대 ${D.targets.map(esc).join(", ")}를 놓고 같은 조건에서 하나만 바꿔 계산했습니다.</p>
    <ul>
      <li><b>스킬 선마</b>: 레벨 9에서 가장 좋은 짧은 딜교(스킬 + 평타)를 20초 동안 반복했을 때 넣는 피해.</li>
      <li><b>룬</b>: 레벨 6 라인전 20초 딜교 피해, 또는 아이템 3개 레벨 11 올인 처치 시간. 신속(난입)은 카이팅 여유로 봅니다.</li>
      <li><b>아이템</b>: 핵심 템 하나를 바꾼 뒤 1:1 결투 우위 = 상대가 나를 잡는 시간 ÷ 내가 상대를 잡는 시간. 높을수록 유리합니다.</li>
    </ul>
    <p>한계: 스킬 수치는 공개 데이터에서 자동 변환한 근사치라 일부 스킬(변신, 충전, 소환물 등)이 빠질 수 있습니다. 아이템 고유 효과와 일부 룬(기민한 발놀림, 여진, 수호자, 빙결 강화, 봉인 풀린 주문서)은 계산하지 않거나 같은 조건끼리만 비교했습니다. 숫자는 "해볼 만한 후보"를 고르는 용도이고, 실제 게임에서 확인이 필요합니다.</p>
  </details>`;
}

function route() {
  const [k, r] = decodeURIComponent(location.hash.slice(1)).split("/");
  k ? champ(k, r) : home();
}
window.addEventListener("hashchange", route);
route();
