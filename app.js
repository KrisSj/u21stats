// U21-sidan: läser data/bundle.json och räknar ihop allt i webbläsaren,
// så att varje vy kan filtreras på tävling (alla, U21-serien, U21-cuper).
"use strict";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = new Intl.NumberFormat("sv-SE");
const fmt1 = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat("sv-SE", { notation: "compact", maximumFractionDigits: 1 });
const RES_TEXT = { V: "Vinst", O: "Oavgjort", F: "Förlust" };

let data = null;
const state = { view: "overview", cat: "all", sort: { key: "apps", dir: -1 }, onlySquad: true };

const catLabel = (c) => (c === "serie" ? "U21-serien" : c === "cup" ? "U21-cup" : c);
const matchesFor = (cat) => data.matches.filter((m) => cat === "all" || m.category === cat);
const played = (list) => list.filter((m) => m.played);
const resBadge = (r) => (r ? `<span class="res ${r}" title="${RES_TEXT[r]}">${r}</span>` : `<span class="pill">kommande</span>`);
const score = (m) => (m.played ? `${m.goalsFor}–${m.goalsAgainst}` : "–");
const date = (d) => String(d ?? "").slice(0, 16);
const flag = (c) => (c ? `<span class="pill" title="Land">${esc(c.toUpperCase())}</span>` : "");

// ---------- Uträkningar ----------

function summarize(list) {
  const s = { played: 0, V: 0, O: 0, F: 0, gf: 0, ga: 0, clean: 0, scoreless: 0, spectators: 0, specN: 0, withStats: 0, sums: {}, opp: {} };
  for (const m of played(list)) {
    s.played++; s[m.result]++; s.gf += m.goalsFor; s.ga += m.goalsAgainst;
    if (m.goalsAgainst === 0) s.clean++;
    if (m.goalsFor === 0) s.scoreless++;
    if (m.info?.spectators) { s.spectators += m.info.spectators; s.specN++; }
    const st = m.stats?.teams;
    if (!st) continue;
    s.withStats++;
    for (const [k, v] of Object.entries(st[data.team.id] ?? {})) s.sums[k] = (s.sums[k] ?? 0) + v;
    for (const [k, v] of Object.entries(st[m.opponentId] ?? {})) s.opp[k] = (s.opp[k] ?? 0) + v;
  }
  s.points = s.V * 3 + s.O;
  return s;
}

function playerStats(list) {
  const tid = data.team.id;
  const out = new Map();
  const get = (id, name, shirt) => {
    if (!out.has(id)) out.set(id, { id, name, shirt, apps: 0, goals: 0, own: 0, yellow: 0, red: 0, V: 0, O: 0, F: 0,
      statN: 0, assists: 0, passes: 0, lost: 0, saves: 0, best: 0, subIn: 0, subOut: 0 });
    return out.get(id);
  };
  for (const m of played(list)) {
    const us = m.info?.teams?.find((t) => t.id === tid);
    for (const p of us?.players ?? []) {
      const s = get(p.id, p.name, p.shirt);
      s.apps++; s.goals += p.goals; s.own += p.own; s.yellow += p.yellow; s.red += p.red; s[m.result]++;
    }
    if (!m.stats) continue;
    for (const [pid, ps] of Object.entries(m.stats.players)) {
      if (Number(ps.team) !== tid) continue;
      const s = get(Number(pid), "?", null);
      s.statN++; s.assists += ps.assists; s.passes += ps.passes; s.lost += ps.lost; s.saves += ps.saves;
    }
    const best = Number(m.stats.best?.[tid]);
    if (best && out.has(best)) out.get(best).best++;
    for (const e of m.stats.events) {
      if (e.type !== "sub" || Number(e.team) !== tid) continue;
      if (out.has(Number(e.pid))) out.get(Number(e.pid)).subIn++;
      if (out.has(Number(e.out))) out.get(Number(e.out)).subOut++;
    }
  }
  // Truppinfo (ålder, värde osv.) för spelare som är kvar i klubben. Spelare utan U21-match tas också med.
  for (const p of data.squad) {
    const s = get(p.id, p.name, p.shirt);
    Object.assign(s, { inSquad: true, age: p.age, country: p.country, value: p.value, salary: p.salary, height: p.height, injury: p.injury });
    s.name = p.name; s.shirt = p.shirt;
  }
  for (const s of out.values()) {
    s.passPct = s.passes + s.lost ? Math.round((100 * s.passes) / (s.passes + s.lost)) : null;
    s.winPct = s.apps ? Math.round((100 * s.V) / s.apps) : null;
  }
  return [...out.values()];
}

// ---------- Vyer ----------

function tile(label, value, detail = "") {
  return `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div>${detail ? `<div class="detail">${detail}</div>` : ""}</div>`;
}

function renderOverview() {
  const list = matchesFor(state.cat);
  const s = summarize(list);
  const diff = s.gf - s.ga;
  $("#tiles").innerHTML = s.played
    ? [
        tile("Spelade matcher", fmt.format(s.played), `${list.length - s.played} kommande`),
        tile("Vinst–oavgjort–förlust", `${s.V}–${s.O}–${s.F}`, `${Math.round((100 * s.V) / s.played)} % vinster`),
        tile("Poäng", fmt.format(s.points), `${fmt1.format(s.points / s.played)} per match`),
        tile("Målskillnad", `${diff > 0 ? "+" : ""}${diff}`, `${s.gf} gjorda, ${s.ga} insläppta`),
        tile("Mål per match", fmt1.format(s.gf / s.played), `${fmt1.format(s.ga / s.played)} insläppta per match`),
        tile("Hållna nollor", fmt.format(s.clean), `${s.scoreless} matcher utan eget mål`),
        tile("Publik, snitt", s.specN ? fmt.format(Math.round(s.spectators / s.specN)) : "–", s.specN ? `${fmt.format(s.spectators)} totalt` : ""),
      ].join("")
    : `<p class="empty">Inga spelade U21-matcher än.</p>`;

  // Per tävling
  const comps = {};
  for (const m of list) (comps[m.typeName ?? m.type] ??= []).push(m);
  const rows = Object.entries(comps).map(([name, ms]) => {
    const c = summarize(ms);
    return `<tr><td class="l">${esc(name)} <span class="pill">${catLabel(ms[0].category)}</span></td><td>${c.played}</td><td>${c.V}</td><td>${c.O}</td><td>${c.F}</td><td>${c.gf}–${c.ga}</td><td>${c.points}</td></tr>`;
  });
  $("#competitions").innerHTML = rows.length
    ? `<table class="data"><thead><tr><th class="l">Tävling</th><th>M</th><th>V</th><th>O</th><th>F</th><th>Mål</th><th>P</th></tr></thead><tbody>${rows.join("")}</tbody></table>`
    : `<p class="empty">Inga matcher.</p>`;

  // Skytteliga
  const scorers = playerStats(list).filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals || a.apps - b.apps).slice(0, 10);
  $("#scorers").innerHTML = scorers.length
    ? `<table class="data"><thead><tr><th class="l">Spelare</th><th>Matcher</th><th>Mål</th><th>Mål/match</th></tr></thead><tbody>${scorers
        .map((p) => `<tr class="${p.inSquad ? "" : "dim"}"><td class="l">${esc(p.name)}</td><td>${p.apps}</td><td>${p.goals}</td><td>${fmt1.format(p.goals / p.apps)}</td></tr>`)
        .join("")}</tbody></table>`
    : `<p class="empty">Inga mål än.</p>`;

  $("#recent").innerHTML = matchRows(list.slice(0, 6), false);

  // Lagstatistik ur matchviewern (bara när den finns)
  $("#team-stats-card").hidden = !s.withStats;
  if (s.withStats) {
    const L = [["possession", "Bollinnehav (%)"], ["shotsOnGoal", "Skott på mål"], ["shotsWide", "Skott utanför"], ["goodPasses", "Lyckade passningar"],
      ["interceptedPasses", "Brutna passningar"], ["tacklesWon", "Vunna tacklingar"], ["saves", "Räddningar"], ["corners", "Hörnor"], ["freekicks", "Frisparkar"], ["distance", "Löpt sträcka (m)"]];
    const avg = (o, k) => (o[k] === undefined ? "–" : fmt1.format(o[k] / s.withStats));
    $("#team-stats").innerHTML = `<p class="muted small">Bygger på ${s.withStats} av ${s.played} matcher.</p>
      <table class="data stat-compare"><thead><tr><th>Vi</th><th></th><th>Motståndare</th></tr></thead><tbody>${L
        .map(([k, l]) => `<tr><td>${avg(s.sums, k)}</td><td>${l}</td><td>${avg(s.opp, k)}</td></tr>`).join("")}</tbody></table>`;
  }
}

function matchRows(list, open = false) {
  if (!list.length) return `<p class="empty">Inga matcher.</p>`;
  return list.map((m) => `
    <details class="match" ${open ? "open" : ""} data-id="${m.id}">
      <summary>
        <span class="date">${date(m.date)}</span>
        ${resBadge(m.result)}
        <span class="opp">${m.home ? "Hemma mot" : "Borta mot"} <strong>${esc(m.opponent)}</strong> ${flag(m.opponentCountry)}</span>
        <span class="comp"><span class="pill">${esc(m.typeName ?? catLabel(m.category))}</span></span>
        <span class="score">${score(m)}</span>
      </summary>
      <div class="match-body"></div>
    </details>`).join("");
}

function matchDetail(m) {
  if (!m.played) return `<p class="empty">Matchen är inte spelad än.</p>`;
  if (!m.info) return `<p class="empty">Matchdetaljerna är inte hämtade än.</p>`;
  const tid = data.team.id;
  const ev = m.stats?.events ?? [];
  const subsIn = new Map(ev.filter((e) => e.type === "sub").map((e) => [Number(e.pid), e.min]));
  const subsOut = new Map(ev.filter((e) => e.type === "sub").map((e) => [Number(e.out), e.min]));
  const goalMins = {};
  for (const e of ev) if (e.type === "goal") (goalMins[e.pid] ??= []).push(e.min);
  const ps = m.stats?.players ?? {};
  const best = m.stats?.best ?? {};

  const side = (t) => `
    <div>
      <h3>${esc(t.name)} ${t.field === "home" ? "(hemma)" : "(borta)"} · ${t.goals}</h3>
      <ul>${t.players.map((p) => {
        const bits = [];
        if (p.goals) bits.push(`⚽ ${p.goals > 1 ? p.goals + "×" : ""}${goalMins[p.id] ? " " + goalMins[p.id].join("’, ") + "’" : ""}`);
        if (p.own) bits.push(`självmål${p.own > 1 ? " ×" + p.own : ""}`);
        if (ps[p.id]?.assists) bits.push(`assist ${ps[p.id].assists}`);
        if (p.yellow) bits.push(`<span class="card-icon y" title="Gult kort"></span>${p.yellow > 1 ? "×" + p.yellow : ""}`);
        if (p.red) bits.push(`<span class="card-icon r" title="Rött kort"></span>`);
        if (subsIn.has(p.id)) bits.push(`in ${subsIn.get(p.id)}’`);
        if (subsOut.has(p.id)) bits.push(`ut ${subsOut.get(p.id)}’`);
        if (String(best[t.id]) === String(p.id)) bits.push(`★ bäst i laget`);
        return `<li><span class="no">${p.shirt ?? ""}</span><span>${esc(p.name)}</span><span class="ev small">${bits.join(" · ")}</span></li>`;
      }).join("")}</ul>
    </div>`;
  const [a, b] = [...m.info.teams].sort((x) => (x.id === tid ? -1 : 1));
  let stats = "";
  const st = m.stats?.teams;
  if (st) {
    const L = [["possession", "Bollinnehav (%)"], ["shotsOnGoal", "Skott på mål"], ["shotsWide", "Skott utanför"], ["goodPasses", "Lyckade passningar"],
      ["interceptedPasses", "Brutna passningar"], ["tacklesWon", "Vunna tacklingar"], ["saves", "Räddningar"], ["corners", "Hörnor"], ["freekicks", "Frisparkar"], ["distance", "Löpt sträcka (m)"]];
    stats = `<table class="data stat-compare"><thead><tr><th>${esc(a.name)}</th><th></th><th>${esc(b.name)}</th></tr></thead><tbody>${L
      .map(([k, l]) => `<tr><td>${fmt.format(st[a.id]?.[k] ?? 0)}</td><td>${l}</td><td>${fmt.format(st[b.id]?.[k] ?? 0)}</td></tr>`).join("")}</tbody></table>`;
  } else {
    stats = `<p class="muted small">Matchstatistik (bollinnehav, skott, passningar, byten) saknas för den här matchen.</p>`;
  }
  return `<p class="muted small">${esc(m.typeName ?? "")} · ${date(m.date)} · Publik ${m.info.spectators ? fmt.format(m.info.spectators) : "–"} · <a href="https://www.managerzone.com/?p=match&sub=result&mid=${m.id}" target="_blank" rel="noopener">Öppna i ManagerZone</a></p>
    <div class="lineups">${side(a)}${side(b)}</div>${stats}`;
}

function renderMatches() {
  const list = matchesFor(state.cat);
  $("#match-count").textContent = `(${list.length})`;
  $("#match-list").innerHTML = matchRows(list);
}

const COLS = [
  ["shirt", "Nr", "r"], ["name", "Spelare", "l"], ["age", "Ålder"], ["apps", "Matcher"], ["V", "V"], ["O", "O"], ["F", "F"], ["winPct", "Vinst %"],
  ["goals", "Mål"], ["assists", "Assist"], ["own", "Självmål"], ["yellow", "Gula"], ["red", "Röda"], ["passes", "Lyckade pass"], ["passPct", "Pass %"],
  ["saves", "Räddn."], ["best", "Bäst i laget"], ["subIn", "In"], ["subOut", "Ut"], ["value", "Värde"], ["salary", "Lön"],
];

function renderPlayers() {
  let rows = playerStats(matchesFor(state.cat));
  if (state.onlySquad) rows = rows.filter((p) => p.inSquad);
  const { key, dir } = state.sort;
  rows.sort((a, b) => {
    const x = a[key], y = b[key];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === "string" ? x.localeCompare(y, "sv") : x - y) * dir;
  });
  const cell = (p, k) => {
    const v = p[k];
    if (v == null) return "–";
    if (k === "name") return `${esc(v)}${p.injury ? ` <span class="pill" title="Skadad">skadad</span>` : ""}`;
    if (k === "value" || k === "salary") return compact.format(v);
    if (k === "passPct" || k === "winPct") return `${v} %`;
    return typeof v === "number" ? fmt.format(v) : esc(v);
  };
  const head = COLS.map(([k, l, a]) =>
    `<th class="sortable ${a === "l" ? "l" : ""}" data-key="${k}" ${k === key ? `aria-sort="${dir < 0 ? "descending" : "ascending"}"` : ""}>${l}${k === key ? (dir < 0 ? " ▼" : " ▲") : ""}</th>`).join("");
  const body = rows.map((p) => `<tr class="${p.inSquad ? "" : "dim"}">${COLS.map(([k, , a]) => `<td class="${a === "l" ? "l" : ""}">${cell(p, k)}</td>`).join("")}</tr>`).join("");
  $("#player-table").innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body || `<tr><td class="l" colspan="${COLS.length}">Inga spelare.</td></tr>`}</tbody>`;
}

function render() {
  for (const v of ["overview", "matches", "players"]) $(`#view-${v}`).hidden = v !== state.view;
  if (state.view === "overview") renderOverview();
  if (state.view === "matches") renderMatches();
  if (state.view === "players") renderPlayers();
}

// ---------- Händelser ----------

document.addEventListener("click", (e) => {
  const tab = e.target.closest(".tabs button");
  if (tab) {
    state.view = tab.dataset.view;
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b === tab)));
    history.replaceState(null, "", `#${state.view}`);
    render();
  }
  const f = e.target.closest(".filters button");
  if (f) {
    state.cat = f.dataset.cat;
    document.querySelectorAll(".filters button").forEach((b) => b.setAttribute("aria-pressed", String(b === f)));
    render();
  }
  const th = e.target.closest("th.sortable");
  if (th) {
    const k = th.dataset.key;
    state.sort = state.sort.key === k ? { key: k, dir: -state.sort.dir } : { key: k, dir: ["name", "shirt"].includes(k) ? 1 : -1 };
    renderPlayers();
  }
});
// Matchdetaljer byggs först när matchen öppnas.
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (!d.classList?.contains("match") || !d.open) return;
  const body = d.querySelector(".match-body");
  if (!body.innerHTML) body.innerHTML = matchDetail(data.matches.find((m) => String(m.id) === d.dataset.id));
}, true);
$("#only-squad").addEventListener("change", (e) => { state.onlySquad = e.target.checked; renderPlayers(); });

// ---------- Start ----------

fetch("data/bundle.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
  .then((d) => {
    data = d;
    const t = d.team;
    if (t.name) { $("#team-name").textContent = `${t.name} · U21`; document.title = `${t.name} · U21-satsningen`; }
    $("#team-sub").textContent = `U21-serien och U21-cuper på ManagerZone · ${d.squad.length} spelare i truppen (högst ${d.config.max_age} år)`;
    $("#updated").textContent = `Data hämtad ${new Date(t.updated ?? d.generated).toLocaleString("sv-SE")} från ManagerZone.`;
    if (d.config.season_start) {
      $("#notice").hidden = false;
      $("#notice").textContent = `Visar matcher från ${d.config.season_start}.`;
    }
    const v = location.hash.slice(1);
    if (["overview", "matches", "players"].includes(v)) document.querySelector(`.tabs button[data-view="${v}"]`).click();
    else render();
  })
  .catch((err) => {
    $("#notice").hidden = false;
    $("#notice").textContent = `Kunde inte läsa data/bundle.json (${err.message}). Kör hämtningen först.`;
  });
