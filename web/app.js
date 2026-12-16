// 뉴메타 연구소: 라인별 챔피언 목록 → 현재 주력 빌드 + 메타보다 나은 새 빌드
{
const D = JSON.parse(document.getElementById("data").textContent);
const app = document.getElementById("app");
const ROLES = [["TOP", "탑"], ["JUNGLE", "정글"], ["MIDDLE", "미드"], ["BOTTOM", "원딜"], ["SUPPORT", "서포터"]];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const IMG = D.icons || {};   // { champ: {Key: [열, 행]}, item: {...}, rune: {...}, grid: {champ: [열 수, 행 수]} }
const img = (kind, id, label, cls = "") => {
  const p = IMG[kind] && IMG[kind][id];
  if (!p) return `<span class="ic ph ${cls}">${esc(String(label).slice(0, 1))}</span>`;
  const [n, m] = IMG.grid[kind];
  const pct = (v, t) => t > 1 ? (v / (t - 1) * 100).toFixed(3) : 0;
  return `<span class="ic ${cls}" role="img" aria-label="${esc(label)}" style="background:url(img/${kind}.webp) ${pct(p[0], n)}% ${pct(p[1], m)}%/${n * 100}% ${m * 100}%"></span>`;
};
const list = Object.entries(D.champions).map(([k, c]) => ({ k, ...c }));
let q = "", role = "TOP";
try { role = localStorage.getItem("nm-role") || "TOP"; } catch (e) {}

function home() {
  app.innerHTML = `
    <header class="hero"><h1>뉴메타 연구소</h1>
      <p>챔피언을 고르면 지금 많이 쓰는 빌드와, 스킬 구조와 딱 맞물리는 아이템·룬을 찾아 <b>왜 먹히는지</b>와 함께 보여 줍니다. 계산상 메타보다 나은 게 없으면 추천하지 않습니다.</p></header>
    <input type="search" id="q" placeholder="챔피언 검색 (예: 르블랑, 티모)" value="${esc(q)}" autocomplete="off">
    <nav class="tabs" id="roles">${ROLES.map(([r, n]) => `<button class="tab${r === role && !q ? " on" : ""}" data-r="${r}">${n}</button>`).join("")}</nav>
    <div id="list"></div>
    ${method()}`;
  const qi = document.getElementById("q");
  qi.oninput = () => { q = qi.value.trim(); renderList(); document.querySelectorAll(".tab").forEach(b => b.classList.toggle("on", !q && b.dataset.r === role)); };
  document.getElementById("roles").onclick = e => {
    const b = e.target.closest(".tab"); if (!b) return;
    role = b.dataset.r; q = ""; qi.value = "";
    try { localStorage.setItem("nm-role", role); } catch (err) {}
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("on", x.dataset.r === role));
    renderList();
  };
  renderList();
}

function renderList() {
  const box = document.getElementById("list");
  let rows = [];
  if (q) {
    const ql = q.toLowerCase();
    for (const c of list) if (c.name.includes(q) || c.k.toLowerCase().includes(ql)) for (const r of c.roles) rows.push([c, r]);
  } else {
    for (const c of list) for (const r of c.roles) if (r.role === role) rows.push([c, r]);
  }
  rows.sort((a, b) => b[1].games - a[1].games);
  box.innerHTML = rows.length ? `<div class="rows">${rows.map(([c, r]) => `
    <button class="row" data-k="${esc(c.k)}" data-r="${r.role}">
      ${img("champ", c.k, c.name, "big")}
      <span class="nm"><b>${esc(c.name)}</b><small>${r.role_ko} · ${r.games.toLocaleString()}판 · 승률 ${r.wr}%</small></span>
      ${(r.hidden || []).length ? `<span class="nb hid">숨은 템 ${r.hidden.length}</span>` : ""}<span class="${r.builds.length ? "nb" : "nb none"}">${r.builds.length ? `새 빌드 ${r.builds.length}` : "메타 유지"}</span>
    </button>`).join("")}</div>` : `<p class="empty">찾는 챔피언이 없습니다.</p>`;
  box.onclick = e => { const b = e.target.closest(".row"); if (b) location.hash = b.dataset.k + "-" + b.dataset.r.toLowerCase(); };
}

const itemChip = (it, isNew) => `<span class="item${isNew ? " new" : ""}">${img("item", it.id, it.name)}<span>${esc(it.name)}${it.calc === false ? `<sup title="고유 효과는 계산에 넣지 못함">*</sup>` : ""}</span></span>`;
const orderTxt = o => o.split("").map((x, i) => `<b class="sk">${x}</b>${i < 2 ? "<i>›</i>" : ""}`).join("");

function buildBlock({ keystone, keystone_id, tree, items, order }, flags = {}) {
  return `<div class="bld">
    <div class="ln"><span class="lb">룬</span><span class="item${flags.ks ? " new" : ""}">${img("rune", keystone_id, keystone)}<span>${esc(keystone)}${tree ? ` <small>${esc(tree)}</small>` : ""}</span></span></div>
    <div class="ln"><span class="lb">아이템</span><span class="its">${items.map(it => itemChip(it, it.new)).join("")}</span></div>
    <div class="ln"><span class="lb">스킬 선마</span><span class="ord${flags.order ? " new" : ""}">${orderTxt(order)}</span></div>
  </div>`;
}

function fmt(v, unit) { return unit === "배" ? v.toFixed(2) + "배" : Math.round(v).toLocaleString(); }

function card(b) {
  return `<article class="card">
    <div class="top"><h4>${esc(b.title)}</h4><span class="gain">${b.intent === "duel" ? "1:1 결투" : "라인전 딜교"} +${b.gain}%</span></div>
    ${b.hook_line ? `<p class="hook">${esc(b.hook_line)}</p>` : ""}
    ${buildBlock({ keystone: b.keystone, keystone_id: b.keystone_id, tree: b.tree, items: b.items, order: b.order }, { ks: b.ks_new, order: b.order_new })}
    <ul class="why">${b.why.map(w => `<li>${esc(w)}</li>`).join("")}</ul>
    <details><summary>${esc(b.metric)} · 상대별 숫자</summary>
      <table><tr><th>상대</th><th>지금 빌드</th><th>새 빌드</th></tr>
      ${b.rows.map(r => `<tr><td>${esc(r.target)}</td><td>${fmt(r.base, r.unit)}</td><td class="${r.better ? "up" : "down"}">${fmt(r.new, r.unit)}</td></tr>`).join("")}</table>
    </details>
  </article>`;
}

const sgn = v => (v > 0 ? "+" : "") + v + "%";
function hiddenCard(h) {
  const it = { id: h.id, name: h.name };
  return `<article class="card hidden">
    <div class="top"><h4>${img("item", h.id, h.name, "big")} ${esc(h.name)}</h4><span class="gain">승률 +${h.gap}%p</span></div>
    <p class="stat"><b>${esc(h.slot_ko)} 아이템으로 산 ${h.games.toLocaleString()}판, 승률 ${h.wr}%.</b> 같은 자리에 다른 아이템을 산 판은 ${h.slot_wr}%. 이 자리에서 ${h.pick}%만 고르는 아이템입니다.</p>
    <p class="hook">${h.hook_title ? `<b>${esc(h.hook_title)}</b>: ` : ""}${esc(h.hook_line)}</p>
    ${h.build && Math.max(h.calc.duel, h.calc.lane) >= 5 ? `<p class="sub">핵심 칸에서 ${esc(h.build.replaces)} 대신 일찍 올려도 좋습니다 (계산, 레벨 11): 1:1 결투 ${sgn(h.calc.duel)}, 라인전 딜교 ${sgn(h.calc.lane)}</p>
      ${buildBlock(h.build, { ks: h.build.ks_new })}`
    : `<p class="sub">핵심 3코어를 다 맞춘 뒤 ${esc(h.slot_ko)}로 사는 아이템입니다.${h.calc && h.calc.duel < 0 ? ` 일찍 올리면 계산상 오히려 약해집니다 (결투 ${sgn(h.calc.duel)}).` : ""}</p>
      <div class="bld"><div class="ln"><span class="lb">${esc(h.slot_ko)}</span><span class="its">${itemChip(it, true)}</span></div></div>`}
  </article>`;
}

function champ(k, rk) {
  const c = D.champions[k];
  if (!c) { location.hash = ""; return; }
  const r = c.roles.find(x => x.role.toLowerCase() === rk) || c.roles[0];
  const m = r.meta;
  const opts = m.options.filter(o => !m.items.some(i => i.id === o.id));
  const start = [];
  for (const it of m.start) { const f = start.find(x => x.id === it.id); f ? f.n++ : start.push({ ...it, n: 1 }); }
  start.forEach(x => { if (x.n > 1) x.name += " ×" + x.n; });
  app.innerHTML = `
    <button class="back" id="back">← 목록</button>
    <header class="ch">${img("champ", k, c.name, "huge")}<div><h2>${esc(c.name)}</h2>
      <nav class="tabs sm">${c.roles.map(x => `<button class="tab${x.role === r.role ? " on" : ""}" data-r="${x.role}">${x.role_ko} <small>${x.wr}%</small></button>`).join("")}</nav></div></header>
    <section><h3>지금 주로 쓰는 빌드</h3>
      <p class="src">${esc(D.source)} · ${r.games.toLocaleString()}판 · 승률 ${r.wr}%</p>
      <div class="card meta">${buildBlock({ keystone: m.keystone, keystone_id: m.keystone_id, tree: m.tree, items: m.items, order: m.order })}
      ${start.length ? `<div class="ln"><span class="lb">시작</span><span class="its">${start.map(it => itemChip(it)).join("")}</span></div>` : ""}
      ${opts.length ? `<div class="ln"><span class="lb">후반 선택</span><span class="its">${opts.map(it => itemChip(it)).join("")}</span></div>` : ""}
      </div></section>
    <section><h3>실제 판에서 이기는 숨은 아이템</h3>
      <p class="src">${esc(D.source)} · 4~6번째 아이템 통계에서 픽률 ${D.hidden_rule ? D.hidden_rule.pick_max : 15}% 이하, ${D.hidden_rule ? D.hidden_rule.min_games : 150}판 이상, 같은 자리 평균보다 확실히 높은 것만</p>
      ${r.hidden === undefined ? `<p class="empty">이 챔피언은 판 데이터를 아직 받지 못했습니다.</p>` : r.hidden.length ? r.hidden.map(hiddenCard).join("") : `<p class="empty">표본이 충분하면서 메타보다 확실히 많이 이기는 숨은 아이템은 없습니다.</p>`}
    </section>
    <section><h3>스킬 구조로 계산한 시너지 빌드</h3>
      ${r.builds.length ? r.builds.map(card).join("") : `<p class="empty">계산해 보니 지금 빌드보다 확실히 나은 조합이 없습니다. 지금 빌드를 그대로 쓰는 게 좋습니다.</p>`}
      ${r.notes.length ? `<p class="note">${r.notes.map(esc).join(" ")}</p>` : ""}
    </section>
    ${method()}`;
  document.getElementById("back").onclick = () => { location.hash = ""; };
  app.querySelector(".ch .tabs").onclick = e => { const b = e.target.closest(".tab"); if (b) location.hash = k + "-" + b.dataset.r.toLowerCase(); };
  window.scrollTo(0, 0);
}

function method() {
  return `<details class="how"><summary>어떻게 계산했나요?</summary>
    <p>지금 빌드는 ${esc(D.source)} 통계에서 가장 많이 쓰는 룬 핵심, 핵심 아이템, 스킬 선마입니다. 패치 ${esc(D.riot_patch)}.</p>
    <p><b>숨은 아이템</b>은 실제 판 데이터에서 찾습니다. 4·5·6번째 아이템 자리마다 그 아이템을 산 판의 승률을 같은 자리에 다른 아이템을 산 판과 비교해, 픽률은 낮은데 승률 차이가 우연으로 보기 어려운 것(두 비율 z 검정 2 이상)만 남깁니다. 챔피언 성향에 안 맞는 아이템은 데이터가 좋아도 뺍니다. 늦게 사는 아이템은 이기고 있는 판에 더 자주 사는 경향이 있어 승률이 조금 부풀 수 있습니다.</p>
    <p>먼저 스킬 구조에서 연결고리(평타마다 터지는 스킬, AD 챔피언의 숨은 AP 계수, 평타 강화 스킬과 주문검, 짧은 쿨 스킬, 체력 비례 피해 등)를 찾고, 그 고리에 맞는 아이템을 지금 빌드의 한 칸에 넣어 계산했습니다. 어울리는 룬도 함께 시험했습니다. 상대는 ${D.targets.map(esc).join(", ")}입니다.</p>
    <ul><li><b>1:1 결투형</b>: 상대가 나를 잡는 시간 ÷ 내가 상대를 잡는 시간 (레벨 11, 신발 + 아이템 3개).</li>
    <li><b>라인전 딜교형</b>: 레벨 9에 첫 아이템으로 짧은 딜교(스킬 + 평타)를 20초 동안 반복한 피해. 결투 우위가 10% 넘게 떨어지면 버립니다.</li></ul>
    <p>추천 조건: 메타보다 ${D.min_gain}% 이상 좋아야 하고, 챔피언 성향에 맞는 아이템만 씁니다 (AP 계수가 없는 AD 챔피언에게 AP 아이템을 넣지 않는 식). 이동 불가 기술이 있는 챔피언에게만 여진·빙결 강화를 고려합니다.</p>
    <p>한계: 스킬 수치는 공개 데이터를 자동 변환한 근사치라 변신·충전형 스킬은 빠질 수 있습니다. 아이템 이름 옆 <b>*</b>는 고유 효과를 계산하지 못한 아이템입니다. 봉인 풀린 주문서는 전투 계산 대상이 아닙니다.</p>
  </details>`;
}

function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  const i = h.lastIndexOf("-");
  if (h && i > 0) champ(h.slice(0, i), h.slice(i + 1)); else if (h && D.champions[h]) champ(h, ""); else home();
}
window.addEventListener("hashchange", route);
route();
}
