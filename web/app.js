// 뉴메타 연구소 페이지 동작. 계산은 engine.js (window.NM).
(function () {
  const D = JSON.parse(document.getElementById("nmdata").textContent);
  const E = window.NM;
  const $ = s => document.querySelector(s);
  const h = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (n, d = 0) => n == null ? "—" : n.toLocaleString("ko-KR", { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (x, b) => { const v = (x / b - 1) * 100; return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(0) + "%"; };
  const ROLE = { Marksman: "원거리 딜러", Mage: "마법사", Fighter: "전사", Assassin: "암살자", Tank: "탱커", Support: "서포터" };
  const KS = Object.assign({ "": "룬 핵심 없음" }, Object.fromEntries(Object.entries(D.runes).map(([k, v]) => [k, v.name])));
  const keys = Object.keys(D.champions).sort((a, b) => D.champions[a].name.localeCompare(D.champions[b].name, "ko"));
  const itemName = id => (D.items[id] || {}).name || id;
  const store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

  const S = { champ: "Vayne", role: "", tgChamp: "Malphite", tgPreset: "file:malphite_armor", tab: "allin", stage: 3, levels: [3, 6, 9], ks: ["lethal_tempo", "deathfire"], orders: null, sel: null };

  $("#patch").textContent = D.patch;
  $("#nchamp").textContent = keys.length;

  // ---------- 상대
  function target() {
    if (S.tgPreset.startsWith("file:")) { const t = D.targets[S.tgPreset.slice(5)]; if (t && t.champion === S.tgChamp) return t; }
    const p = D.presets[S.tgPreset.startsWith("file:") ? "bruiser" : S.tgPreset] || D.presets.bruiser;
    return { champion: S.tgChamp, label: `${D.champions[S.tgChamp].name} (${p.label})`, items: p.items.filter(i => D.items[i]) };
  }
  function fillTarget() {
    $("#tgChamp").innerHTML = keys.map(k => `<option value="${k}"${k === S.tgChamp ? " selected" : ""}>${h(D.champions[k].name)}${D.kits[k] ? "" : ""}</option>`).join("");
    const files = Object.entries(D.targets).filter(([, t]) => t.champion === S.tgChamp);
    if (S.tgPreset.startsWith("file:") && !files.some(([id]) => "file:" + id === S.tgPreset)) S.tgPreset = files.length ? "file:" + files[0][0] : "bruiser";
    $("#tgPreset").innerHTML = files.map(([id, t]) => `<option value="file:${id}">저장된 상대: ${h(t.label)}</option>`).join("")
      + Object.entries(D.presets).map(([k, p]) => `<option value="${k}">${h(p.label)} 빌드</option>`).join("");
    $("#tgPreset").value = S.tgPreset;
    const t = target();
    $("#tgItems").textContent = "상대 아이템 순서: " + t.items.map(itemName).join(" → ") + (t.notes ? ` · ${t.notes}` : "");
  }
  function tgStart() {
    const p = S.tgPreset.startsWith("file:") ? (D.targets[S.tgPreset.slice(5)] || {}).start_item : null;
    if (p) return p;
    const pr = S.tgPreset.startsWith("file:") ? "" : S.tgPreset;
    if (pr === "ap_mage" || (!pr && D.champions[S.tgChamp].tags[0] === "Mage")) return "1056";
    if (/tank/.test(pr) || (!pr && D.champions[S.tgChamp].tags[0] === "Tank")) return "1054";
    return "1055";
  }
  $("#tgChamp").onchange = e => { S.tgChamp = e.target.value; fillTarget(); $("#trTg").value = tgStart(); render(); };
  $("#tgPreset").onchange = e => { S.tgPreset = e.target.value; fillTarget(); $("#trTg").value = tgStart(); render(); };

  // ---------- 챔피언 목록
  $("#roleSeg").innerHTML = [["", "전체"], ...Object.entries(ROLE)].map(([k, v]) => `<button data-role="${k}" aria-pressed="${k === S.role}">${v}</button>`).join("");
  $("#roleSeg").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.role = b.dataset.role; [...$("#roleSeg").children].forEach(x => x.setAttribute("aria-pressed", x === b)); fillList(); };
  $("#chSearch").oninput = fillList;
  function fillList() {
    const q = $("#chSearch").value.trim().toLowerCase();
    const list = keys.filter(k => (!S.role || D.champions[k].tags.includes(S.role)) && (!q || D.champions[k].name.includes(q) || k.toLowerCase().includes(q)));
    list.sort((a, b) => (!!D.kits[b] - !!D.kits[a]) || 0);
    $("#chList").innerHTML = list.map(k => `<button role="option" data-k="${k}" aria-selected="${k === S.champ}">${h(D.champions[k].name)}${D.kits[k] ? '<span class="dot" title="스킬 모델 있음">스킬</span>' : ""}</button>`).join("") || `<p class="mini">찾는 챔피언이 없습니다.</p>`;
  }
  $("#chList").onclick = e => { const b = e.target.closest("button"); if (!b) return; pick(b.dataset.k); };
  function pick(k) { S.champ = k; S.orders = null; S.sel = null; fillList(); setupChamp(); render(); }

  // ---------- 챔피언별 설정
  let spec, kit;
  function myBuilds() { return store.get("nm_builds_" + S.champ) || []; }
  function allBuilds() { return [...spec.builds, ...myBuilds().map(b => Object.assign({ mine: true, tag: "mine" }, b))]; }
  function setupChamp() {
    spec = E.autoSpec(D, S.champ); kit = D.kits[S.champ] || null;
    const ch = D.champions[S.champ];
    const orders = kit ? Object.keys(kit.skill_orders || { [kit.default_order || "QWE"]: "" }) : ["QWE"];
    if (!S.orders) S.orders = kit ? orders.filter(o => o === (kit.default_order || "QWE") || o === "EQW").slice(0, 2) : ["QWE"];
    if (!S.orders.length) S.orders = [orders[0]];
    $("#chHead").innerHTML = `<div class="ct"><b>${h(ch.name)}</b><span class="tag">${ch.tags.map(t => ROLE[t] || t).join(" · ")} · 사거리 ${fmt(ch.range)} · ${ch.melee ? "근접" : "원거리"}</span></div>`
      + (kit ? `<p class="mini">스킬 모델 있음 (${h(kit.source || "")}, 확인 ${h(kit.checked_at || "")}). ${h(kit.notes || "")}</p>`
             : `<p class="mini"><b>스킬 모델이 아직 없습니다.</b> 기본 공격과 아이템, 룬만 계산합니다. 저장소에 <code>kits/${S.champ}.json</code> 을 추가하면 스킬·선마·딜교 분석이 켜집니다.</p>`)
      + (spec.auto ? `<p class="mini">이 챔피언의 빌드 파일이 없어서 역할군(${ROLE[spec.role] || spec.role}) 기본 메타와 아이템 풀을 자동으로 씁니다.</p>` : "");
    // 딜교 옵션
    $("#lvSeg").innerHTML = [1, 3, 6, 9, 11, 13].map(l => `<button data-v="${l}" aria-pressed="${S.levels.includes(l)}">${l}</button>`).join("");
    $("#ksSeg").innerHTML = Object.entries(KS).map(([k, v]) => `<button data-v="${k}" aria-pressed="${S.ks.includes(k)}">${h(v)}</button>`).join("");
    $("#odSeg").innerHTML = orders.map(o => `<button data-v="${o}" aria-pressed="${S.orders.includes(o)}" title="${h((kit && kit.skill_orders || {})[o] || "")}">${o}${kit && kit.skill_orders && kit.skill_orders[o] ? " · " + h(kit.skill_orders[o]) : ""}</button>`).join("");
    const starters = ["1055", "1056", "1054", "1036", "1042", "1043", "1053", "1037", "1001"].filter(i => D.items[i]);
    const opts = sel => [`<option value="">없음</option>`, ...starters.map(i => `<option value="${i}"${i === sel ? " selected" : ""}>${h(itemName(i))}</option>`)].join("");
    const myStart = ch.tags[0] === "Mage" || ch.tags[0] === "Support" ? "1056" : ch.tags[0] === "Tank" ? "1054" : "1055";
    $("#trMy").innerHTML = opts(myStart);
    $("#trTg").innerHTML = opts(tgStart());
    // 탐색, 내 빌드
    $("#exKs").innerHTML = Object.entries(KS).map(([k, v]) => `<option value="${k}">${h(v)}</option>`).join("");
    const mb = spec.builds.find(b => b.tag === "meta"); $("#exKs").value = (mb && mb.keystone) || "";
    $("#myKs").innerHTML = $("#exKs").innerHTML;
    $("#myOd").innerHTML = orders.map(o => `<option>${o}</option>`).join("");
    const legend = Object.keys(D.items).filter(i => D.items[i].gold >= 900).sort((a, b) => itemName(a).localeCompare(itemName(b), "ko"));
    $("#mySlots").innerHTML = [1, 2, 3, 4, 5, 6].map(n => `<label>${n}번째<select data-slot="${n}"><option value="">비움</option>${legend.map(i => `<option value="${i}">${h(itemName(i))} (${fmt(D.items[i].gold)})</option>`).join("")}</select></label>`).join("");
    fillMine();
  }
  const segToggle = (id, arr, cast, single) => $(id).onclick = e => {
    const b = e.target.closest("button"); if (!b) return; const v = cast(b.dataset.v);
    if (single) { arr.length = 0; arr.push(v); } else { const i = arr.indexOf(v); if (i >= 0) { if (arr.length > 1) arr.splice(i, 1); } else arr.push(v); }
    [...$(id).children].forEach(x => x.setAttribute("aria-pressed", arr.includes(cast(x.dataset.v)))); render();
  };
  segToggle("#lvSeg", S.levels, Number); segToggle("#ksSeg", S.ks, String);
  $("#odSeg").onclick = e => { const b = e.target.closest("button"); if (!b) return; const v = b.dataset.v, i = S.orders.indexOf(v); if (i >= 0) { if (S.orders.length > 1) S.orders.splice(i, 1); } else S.orders.push(v); [...$("#odSeg").children].forEach(x => x.setAttribute("aria-pressed", S.orders.includes(x.dataset.v))); render(); };
  $("#trMy").onchange = $("#trTg").onchange = () => render();

  $("#stageSeg").innerHTML = [1, 2, 3, 4, 5, 6].map(n => `<button data-v="${n}" aria-pressed="${n === S.stage}">${n}개</button>`).join("");
  $("#stageSeg").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.stage = +b.dataset.v; [...$("#stageSeg").children].forEach(x => x.setAttribute("aria-pressed", x === b)); render(); };
  $("#useR").onchange = $("#rylaiDot").onchange = () => render();

  $("#tabs").onclick = e => { const b = e.target.closest("button"); if (!b) return; setTab(b.dataset.tab); };
  function setTab(t) { S.tab = t; [...$("#tabs").children].forEach(x => x.setAttribute("aria-pressed", x.dataset.tab === t)); document.querySelectorAll("[data-pane]").forEach(p => p.hidden = p.dataset.pane !== t); render(); }

  // ---------- 올인
  function renderAllin() {
    const t = target(), st = S.stage, lvl = spec.stage_levels[String(st)] || ({ 1: 6 })[st] || 18;
    const opt = { useR: $("#useR").checked, rylaiItemDot: $("#rylaiDot").checked };
    const rows = allBuilds().map(b => ({ b, r: E.simulate(D, S.champ, lvl, b.items.slice(0, st), t, t.items.slice(0, st), spec.runes_as_stats, opt, b.keystone || null, b.order || null) }));
    const base = rows[0].r, bt = base.ttk || 25;
    const maxT = Math.max(...rows.map(x => x.r.ttk || 25));
    $("#allinTable").innerHTML = `<thead><tr><th>빌드</th><th>룬</th><th>골드</th><th>처치 시간</th><th>5초 피해</th><th>둔화 가동률</th><th>카이팅 여유</th><th>물리 유효 체력</th></tr></thead><tbody>`
      + rows.map(({ b, r }, i) => `<tr data-i="${i}" style="cursor:pointer${S.sel === i ? ";background:var(--chip)" : ""}"><td>${b.tag === "meta" ? "" : b.mine ? "✏️ " : "🧪 "}${h(b.label)}<div class="mini">${b.items.slice(0, st).map(itemName).map(h).join(" → ")}</div></td>`
        + `<td>${h(KS[b.keystone || ""])}</td><td class="n">${fmt(r.gold)}</td>`
        + `<td class="n">${r.ttk == null ? "20초+" : fmt(r.ttk, 2) + "초"}${i ? ` <span class="delta ${(r.ttk || 25) > bt ? "up" : "dn"}">${pct(r.ttk || 25, bt)}</span>` : ""}<div class="track"><div class="fill" style="width:${((r.ttk || 25) / maxT * 100).toFixed(0)}%"></div></div></td>`
        + `<td class="n">${fmt(r.win)}</td><td class="n">${fmt(r.slowUp * 100)}%<div class="track"><div class="fill s" style="width:${(r.slowUp * 100).toFixed(0)}%"></div></div></td>`
        + `<td class="n">${(r.kite >= 0 ? "+" : "") + fmt(r.kite)}</td><td class="n">${fmt(r.ehpPhys)}</td></tr>`).join("") + "</tbody>";
    $("#allinTable").onclick = e => { const tr = e.target.closest("tr[data-i]"); if (!tr) return; S.sel = +tr.dataset.i; renderAllin(); };
    const sel = rows[S.sel ?? -1];
    if (sel) {
      const r = sel.r, tot = Object.values(r.bySource).reduce((a, b) => a + b, 0) || 1, srt = Object.entries(r.bySource).sort((a, b) => b[1] - a[1]);
      $("#allinDetail").innerHTML = `<div class="card" style="margin-top:12px"><div class="ct"><b>${h(sel.b.label)}</b><span class="tag">레벨 ${lvl} · ${h(r.kit)} · 상대 체력 ${fmt(r.hp)}</span></div>`
        + (sel.b.idea ? `<p class="mini">${h(sel.b.idea)}</p>` : "")
        + `<div class="bars" style="margin-top:10px">${srt.map(([k, v]) => `<span>${h(k)}</span><div class="track"><div class="fill k" style="width:${(v / srt[0][1] * 100).toFixed(0)}%"></div></div><span>${fmt(v)} (${(v / tot * 100).toFixed(0)}%)</span>`).join("")}</div>`
        + `<p class="mini">기본 공격 ${r.attacks}회 · 물리 ${fmt(r.byType.physical)} / 마법 ${fmt(r.byType.magic)} / 고정 ${fmt(r.byType.true)} · 마법 유효 체력 ${fmt(r.ehpMagic)}</p></div>`;
    } else $("#allinDetail").innerHTML = "";
  }

  // ---------- 딜교
  function renderTrade() {
    const t = target(), my = $("#trMy").value ? [$("#trMy").value] : [], tg = $("#trTg").value ? [$("#trTg").value] : [];
    const combos = new E.Kit(kit, 1).tradeCombos();
    const rows = [];
    for (const L of [...S.levels].sort((a, b) => a - b)) for (const ks of S.ks) for (const od of S.orders) for (const [name, c] of Object.entries(combos)) {
      const r = E.trade(D, S.champ, L, my, t, tg, c, { adaptive: 9 }, { useR: false }, ks || null, od);
      rows.push({ L, ks, od, name, r });
    }
    // 레벨별 최고 세팅
    const best = {};
    for (const x of rows) if (!best[x.L] || x.r.lane20 > best[x.L].r.lane20) best[x.L] = x;
    const metaKs = (spec.builds.find(b => b.tag === "meta") || {}).keystone || "";
    const metaOd = kit ? kit.default_order || "QWE" : "QWE";
    $("#tradeBest").innerHTML = Object.values(best).map(x => {
      const m = rows.filter(y => y.L === x.L && y.ks === metaKs && y.od === metaOd).sort((a, b) => b.r.lane20 - a.r.lane20)[0];
      return `<div class="vc yes"><span class="tag">레벨 ${x.L} 최고 (20초 피해)</span><strong>${h(KS[x.ks])} · ${x.od} · ${h(x.name)}</strong>${fmt(x.r.lane20)} 피해, 상대 체력의 ${(x.r.lane20 / x.r.t.max_hp * 100).toFixed(0)}%`
        + (m && m !== x ? `<div class="mini">메타 세팅(${h(KS[metaKs])} · ${metaOd}) 최고는 ${h(m.name)} ${fmt(m.r.lane20)} → <b>${pct(x.r.lane20, m.r.lane20)}</b></div>` : m ? `<div class="mini">메타 세팅이 최고입니다.</div>` : "") + "</div>";
    }).join("");
    $("#tradeTable").innerHTML = `<thead><tr><th>레벨</th><th>룬</th><th>선마</th><th>콤보</th><th>스킬 등급</th><th>1회 피해</th><th>상대 체력 %</th><th>빠진 뒤 피해</th><th>재사용 주기</th><th>20초 피해</th></tr></thead><tbody>`
      + rows.map(x => `<tr${best[x.L] === x ? ' style="background:var(--chip)"' : ""}><td class="n">${x.L}</td><td>${h(KS[x.ks])}</td><td>${x.od}</td><td>${h(x.name)}</td><td>${h(x.r.kit.split(" · ")[1] || x.r.kit)}</td>`
        + `<td class="n">${fmt(x.r.damage)}</td><td class="n">${(x.r.pct * 100).toFixed(1)}%</td><td class="n">${fmt(x.r.after)}</td><td class="n">${fmt(x.r.cycle, 1)}초</td><td class="n"><b>${fmt(x.r.lane20)}</b> (${x.r.trades20}회)</td></tr>`).join("") + "</tbody>";
  }

  // ---------- 탐색
  $("#exRun").onclick = () => {
    $("#exInfo").textContent = "계산 중…";
    setTimeout(() => {
      const t = target(), st = +$("#exStage").value, t0 = performance.now();
      const res = E.explore(D, spec, t, st, $("#exObj").value, +$("#exNov").value, { useR: true }, $("#exKs").value || null, null, 20);
      const meta = new Set(spec.meta_items || []);
      $("#exInfo").textContent = `후보 ${fmt(res.total)}개 계산 (${((performance.now() - t0) / 1000).toFixed(1)}초). 기준선 ${res.baseLabel}: 처치 시간 ${res.base.ttk ? fmt(res.base.ttk, 2) + "초" : "20초+"}, 카이팅 ${fmt(res.base.kite)}. 레벨 ${res.level}.`;
      const bt = res.base.ttk || 25;
      $("#exTable").innerHTML = `<thead><tr><th>순위</th><th>조합</th><th>골드</th><th>처치 시간</th><th>둔화 가동률</th><th>카이팅 여유</th><th>물리 유효 체력</th><th></th></tr></thead><tbody>`
        + res.top.map((x, i) => `<tr><td class="n">${i + 1}</td><td>${x.items.map(id => meta.has(id) ? h(itemName(id)) : `<b style="color:var(--teal)">${h(itemName(id))}</b>`).join(" → ")}</td><td class="n">${fmt(x.r.gold)}</td>`
          + `<td class="n">${x.r.ttk ? fmt(x.r.ttk, 2) + "초" : "20초+"} <span class="delta ${(x.r.ttk || 25) > bt ? "up" : "dn"}">${pct(x.r.ttk || 25, bt)}</span></td><td class="n">${fmt(x.r.slowUp * 100)}%</td><td class="n">${fmt(x.r.kite)}</td><td class="n">${fmt(x.r.ehpPhys)}</td>`
          + `<td><button class="btn" data-save="${x.items.join(",")}">내 빌드로</button></td></tr>`).join("") + "</tbody>";
    }, 30);
  };
  $("#exTable").onclick = e => {
    const b = e.target.closest("button[data-save]"); if (!b) return;
    const items = b.dataset.save.split(","); const list = myBuilds();
    list.push({ id: "my" + Date.now(), label: "탐색 발견: " + items.slice(1).map(itemName).join(" → "), items, keystone: $("#exKs").value || null });
    store.set("nm_builds_" + S.champ, list); b.textContent = "저장됨"; b.disabled = true; fillMine();
  };

  // ---------- 내 빌드
  function fillMine() {
    const list = myBuilds();
    $("#myList").innerHTML = list.map((b, i) => `<div class="card"><div class="ct"><b>${h(b.label)}</b><button class="btn" data-del="${i}">삭제</button></div><p class="mini">${h(KS[b.keystone || ""])} · ${h(b.order || "")} · ${b.items.map(itemName).map(h).join(" → ")}</p></div>`).join("") || `<p class="mini">저장한 빌드가 없습니다.</p>`;
  }
  $("#myList").onclick = e => { const b = e.target.closest("button[data-del]"); if (!b) return; const l = myBuilds(); l.splice(+b.dataset.del, 1); store.set("nm_builds_" + S.champ, l); fillMine(); };
  $("#mySave").onclick = () => {
    const items = [...document.querySelectorAll("#mySlots select")].map(s => s.value).filter(Boolean);
    if (!items.length) { $("#mySave").textContent = "아이템을 하나 이상 고르세요"; setTimeout(() => $("#mySave").textContent = "빌드 저장", 1500); return; }
    const l = myBuilds(); l.push({ id: "my" + Date.now(), label: $("#myName").value.trim() || "내 빌드 " + (l.length + 1), items, keystone: $("#myKs").value || null, order: $("#myOd").value });
    store.set("nm_builds_" + S.champ, l); fillMine(); $("#mySave").textContent = "저장했습니다 (올인 비교 표에 추가됨)"; setTimeout(() => $("#mySave").textContent = "빌드 저장", 1500);
  };

  // ---------- 발견, 리포트
  const VC = v => /비추천/.test(v) ? "no" : /재미/.test(v) ? "mid" : "yes";
  $("#foundList").innerHTML = D.reports.flatMap(r => r.findings.map(f => ({ r, f }))).map(({ r, f }, i) => `<div class="vc ${VC(f.verdict)}"><span class="tag">${h(D.champions[r.champion].name)} vs ${h(f.vs)} · ${h(f.axis)}</span><strong>${h(f.verdict)}</strong><p>${h(f.idea)}</p><p class="mini">${h(f.number)}</p><button class="btn" data-try="${i}">직접 돌려보기</button></div>`).join("") || `<p class="mini">아직 없습니다.</p>`;
  const flat = D.reports.flatMap(r => r.findings.map(f => ({ r, f })));
  $("#foundList").onclick = e => {
    const b = e.target.closest("button[data-try]"); if (!b) return;
    const { r, f } = flat[+b.dataset.try], t = f.try;
    S.champ = r.champion; S.tgChamp = t.target; S.tgPreset = t.preset; S.orders = null;
    const file = Object.entries(D.targets).find(([, x]) => x.champion === t.target); if (file && t.tab === "allin") S.tgPreset = "file:" + file[0];
    if (t.stage) S.stage = t.stage;
    if (t.tab === "trade") { S.levels.splice(0, 99, t.level); S.ks.splice(0, 99, "lethal_tempo", t.keystone); S.orders = [kitOrder(r.champion), t.order]; }
    fillTarget(); fillList(); setupChamp();
    [...$("#stageSeg").children].forEach(x => x.setAttribute("aria-pressed", +x.dataset.v === S.stage));
    if (t.build) S.sel = allBuilds().findIndex(x => x.id === t.build);
    setTab(t.tab); $("#lab").scrollIntoView({ behavior: "smooth" });
  };
  const kitOrder = c => (D.kits[c] && D.kits[c].default_order) || "QWE";

  function md(src) {
    const inl = s => h(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    const out = [], L = src.split("\n"); let i = 0;
    while (i < L.length) {
      const l = L[i];
      if (/^#{1,6} /.test(l)) { const n = Math.min(l.match(/^#+/)[0].length + 1, 4); out.push(`<h${n}>${inl(l.replace(/^#+ /, ""))}</h${n}>`); i++; continue; }
      if (l.startsWith("|")) {
        const rows = []; while (i < L.length && L[i].startsWith("|")) { rows.push(L[i]); i++; }
        const cells = r => r.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
        const body = rows.slice(2).map(r => "<tr>" + cells(r).map(c => `<td${/^[−+\-]?[\d,.]+(초|%)?( \(.*\))?$/.test(c) ? ' class="n"' : ""}>${inl(c)}</td>`).join("") + "</tr>").join("");
        out.push(`<div class="scroll"><table class="stack"><thead><tr>${cells(rows[0]).map(c => `<th>${inl(c)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`); continue;
      }
      if (/^\s*- /.test(l)) { const it = []; while (i < L.length && /^\s*- /.test(L[i])) { it.push(L[i].replace(/^\s*- (\[ \] )?/, (m, c) => c ? "☐ " : "")); i++; } out.push("<ul>" + it.map(x => `<li>${inl(x)}</li>`).join("") + "</ul>"); continue; }
      if (l.startsWith(">")) { const q = []; while (i < L.length && L[i].startsWith(">")) { q.push(L[i].replace(/^> ?/, "")); i++; } out.push(`<div class="card">${q.map(inl).join("<br>")}</div>`); continue; }
      if (!l.trim()) { i++; continue; }
      const p = []; while (i < L.length && L[i].trim() && !/^(#|\||>|\s*- )/.test(L[i])) { p.push(L[i]); i++; } out.push(`<p>${inl(p.join(" "))}</p>`);
    }
    return out.join("");
  }
  $("#repSeg").innerHTML = D.reports.map((r, i) => `<button data-i="${i}" aria-pressed="${i === 0}">${h(r.title)}</button>`).join("");
  const showRep = i => { const r = D.reports[i]; $("#repBody").innerHTML = r ? md(r.md) : `<p class="mini">리포트가 없습니다.</p>`; };
  $("#repSeg").onclick = e => { const b = e.target.closest("button"); if (!b) return; [...$("#repSeg").children].forEach(x => x.setAttribute("aria-pressed", x === b)); showRep(+b.dataset.i); };
  showRep(0);

  function render() {
    try {
      if (S.tab === "allin") renderAllin();
      else if (S.tab === "trade") renderTrade();
    } catch (err) { console.error(err); $("#allinDetail").innerHTML = `<p class="mini">계산 오류: ${h(err.message)}</p>`; }
  }
  fillTarget(); fillList(); setupChamp(); render();
})();
