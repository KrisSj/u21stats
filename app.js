// U21-sidan: läser data/bundle.json och räknar ihop allt i webbläsaren,
// så att varje vy kan filtreras på tävling (alla, U21-serien, U21 World League, U21-cuper).
"use strict";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = new Intl.NumberFormat("sv-SE");
const fmt1 = new Intl.NumberFormat("sv-SE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const RES_TEXT = { V: "Vinst", O: "Oavgjort", F: "Förlust", K: "Kommande" };
const VIEWS = ["oversikt", "matcher", "spelare", "taktik"];
const GOAL = '<img class="goal" src="assets/goal.png" alt="mål" width="10" height="10">';

let data = null;
let cupWins = 0; // från config.json, uppdateras för hand
const state = { view: "oversikt", cat: "all", sort: { key: "points", dir: -1 }, open: null, tk: [{ i: -1, b: 0 }, { i: -1, b: 0 }, { i: -1, b: 0 }], tkTeam: null };

// ---------- Hjälpare ----------

const toDate = (d) => new Date(String(d).replace(" ", "T"));
const day = (d) => toDate(d).toLocaleDateString("sv-SE", { day: "numeric", month: "short" }).replace(".", "");
const longDay = (d) => toDate(d).toLocaleDateString("sv-SE", { day: "numeric", month: "long" });
const monthName = (d) => toDate(d).toLocaleDateString("sv-SE", { month: "long", year: "numeric" });
const CURRENCY = { SEK: "kr", EUR: "€", USD: "$" };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const wday = (d) => toDate(d).toLocaleDateString("sv-SE", { weekday: "long" });
function untilText(d) {
  const a = new Date(); a.setHours(0, 0, 0, 0);
  const b = toDate(d); b.setHours(0, 0, 0, 0);
  const n = Math.round((b - a) / 864e5);
  return n <= 0 ? "i dag" : n === 1 ? "i morgon" : `om ${n} dagar`;
}
const CAT_SHORT = { serie: "Serien", vl: "World League", cup: "Cup" };
const CAT_LONG = { serie: "U21-serien", vl: "U21 World League", cup: "U21-cuper" };
const comp = (m) => (m.category === "cup" ? esc(m.typeName ?? "U21-cup") : `${CAT_LONG[m.category]}, ${esc(m.typeName)}`);
const res = (r) => `<span class="res ${r}" title="${RES_TEXT[r]}">${r === "K" ? "" : r}</span>`;
// Kommande match: ett hus för hemma, en pil för borta.
const HOUSE = `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M2.5 7.5 8 3l5.5 4.5V13h-3.5V9.5h-4V13H2.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const AWAY = `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const resUpcoming = (m) => `<span class="res K" title="Kommande, ${m.home ? "hemma" : "borta"}">${m.home ? HOUSE : AWAY}</span>`;
const resOf = (m) => (m.played ? m.result : "K");
const us = (m) => m.info?.teams?.find((t) => t.id === data.team.id);
const NAME = () => "Honung SK";

const inCat = () => data.matches.filter((m) => state.cat === "all" || m.category === state.cat);
const playedOf = (list) => list.filter((m) => m.played);

// ---------- Uträkningar ----------

function summarize(list) {
  const s = { played: 0, V: 0, O: 0, F: 0, gf: 0, ga: 0, clean: 0, spectators: 0, specN: 0, withStats: 0, sums: {}, opp: {} };
  for (const m of playedOf(list)) {
    s.played++; s[m.result]++; s.gf += m.goalsFor; s.ga += m.goalsAgainst;
    if (m.goalsAgainst === 0) s.clean++;
    if (m.info?.spectators) { s.spectators += m.info.spectators; s.specN++; if (m.home) s.specMax = Math.max(s.specMax ?? 0, m.info.spectators); }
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
    if (!out.has(id)) out.set(id, { id, name, shirt, apps: 0, goals: 0, own: 0, yellow: 0, red: 0, V: 0, O: 0, F: 0, assists: 0, passes: 0, lost: 0, shots: 0, best: 0 });
    return out.get(id);
  };
  for (const m of playedOf(list)) {
    for (const p of us(m)?.players ?? []) {
      const s = get(p.id, p.name, p.shirt);
      s.apps++; s.goals += p.goals; s.own += p.own; s.yellow += p.yellow; s.red += p.red; s[m.result]++;
    }
    if (!m.stats) continue;
    for (const [pid, ps] of Object.entries(m.stats.players ?? {})) {
      if (Number(ps.team) !== tid || !out.has(Number(pid))) continue;
      const s = out.get(Number(pid));
      s.assists += ps.assists ?? 0; s.passes += ps.passes ?? 0; s.lost += ps.lost ?? 0; s.shots += ps.shots ?? 0;
    }
    const best = Number(m.stats.best?.[tid]);
    if (best && out.has(best)) out.get(best).best++;
  }
  // Passningsprocent = lyckade passningar / (lyckade + brutna). Saknas när spelaren inte har några passningar i statistiken.
  for (const s of out.values()) s.points = s.goals + s.assists;
  for (const s of out.values()) s.passPct = s.passes + s.lost ? Math.round((s.passes / (s.passes + s.lost)) * 100) : null;
  // Släppta 18-åringar (kan inte säljas) tas bort helt ur spelarstatistiken.
  for (const id of data.released ?? []) out.delete(id);
  for (const p of data.squad) {
    const s = get(p.id, p.name, p.shirt);
    Object.assign(s, { inSquad: true, name: p.name, shirt: p.shirt, age: p.age, value: p.value, injury: p.injury });
  }
  return [...out.values()];
}

// ---------- Delar ----------

const crest = (id, cls = "") => `<img class="crest ${cls}" src="data/badges/${id}.png" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;

function row(m, withCrest = false, kick = false) {
  const r = resOf(m);
  return `<div class="row ${r}${withCrest ? " has-crest" : ""}">${r === "K" ? resUpcoming(m) : res(r)}<span class="d">${day(m.date)}</span>${withCrest ? crest(m.opponentId) : ""}
    <span class="o">${esc(m.opponent)}<small>${m.home ? "hemma" : "borta"}</small></span>
    <span class="c">${CAT_SHORT[m.category] ?? "Cup"}</span>
    <span class="r num">${m.played ? `${m.goalsFor}–${m.goalsAgainst}` : kick ? `<span class="kick">${m.date.slice(11, 16)}</span>` : "kommande"}</span></div>`;
}

const STAT_ROWS = [["shotsOnGoal", "Skott på mål"], ["shotsWide", "Skott utanför"], ["goodPasses", "Lyckade passningar"],
  ["interceptedPasses", "Brutna passningar"], ["tacklesWon", "Vunna tacklingar"], ["saves", "Räddningar"], ["corners", "Hörnor"], ["freekicks", "Frisparkar"], ["possession", "Bollinnehav (%)"]];

function compare(a, b, left, right, f = (v) => fmt.format(v)) {
  const rows = STAT_ROWS.filter(([k]) => a[k] !== undefined || b[k] !== undefined);
  return `<table class="compare num"><thead><tr><th>${left}</th><th></th><th>${right}</th></tr></thead><tbody>${rows
    .map(([k, l]) => {
      // Det högre värdet fetas, oavsett lag. Lika värden fetas inte.
      const hiA = (a[k] ?? -Infinity) > (b[k] ?? -Infinity), hiB = (b[k] ?? -Infinity) > (a[k] ?? -Infinity);
      return `<tr><td class="${hiA ? "hi" : ""}">${a[k] === undefined ? "–" : f(a[k])}</td><td>${l}</td><td class="${hiB ? "hi" : ""}">${b[k] === undefined ? "–" : f(b[k])}</td></tr>`;
    }).join("")}</tbody></table>`;
}

function strip(ms) {
  const max = Math.max(...ms.map((m) => Math.abs(m.goalsFor - m.goalsAgainst)), 1);
  const cols = `grid-template-columns: repeat(${ms.length}, minmax(48px, 96px))`;
  const slots = ms.map((m) => {
    const d = m.goalsFor - m.goalsAgainst, h = (Math.abs(d) / max) * 30, sc = `${m.goalsFor}–${m.goalsAgainst}`;
    const t = `${RES_TEXT[m.result]} mot ${esc(m.opponent)}, ${sc}`;
    if (m.result === "O") return `<div class="slot" title="${t}"><div class="bar O"></div><div class="lab num" style="bottom:calc(50% + 10px)">${sc}</div></div>`;
    const bar = d > 0 ? `bottom:50%;height:${h}%` : `top:50%;height:${h}%`;
    const lab = d > 0 ? `bottom:calc(50% + ${h}% + 6px)` : `top:calc(50% + ${h}% + 6px)`;
    return `<div class="slot" title="${t}"><div class="bar ${m.result}" style="${bar}"></div><div class="lab num" style="${lab}">${sc}</div></div>`;
  }).join("");
  return `<div class="strip-scroll"><div class="strip" style="${cols}" role="img" aria-label="Målskillnad per match">${slots}</div>
    <div class="axis" style="${cols}">${ms.map((m) => `<span>${day(m.date)}</span>`).join("")}</div></div>`;
}

// ---------- Översikt ----------

function overview() {
  const list = inCat().slice().sort((a, b) => a.date.localeCompare(b.date));
  const P = playedOf(list);
  const upcoming = list.filter((m) => !m.played);
  if (!P.length) return beforeSeason(upcoming);

  const s = summarize(list);
  const last = P.at(-1);
  const name = NAME();
  const [h, a] = last.home ? [name, esc(last.opponent)] : [esc(last.opponent), name];
  const [hg, ag] = last.home ? [last.goalsFor, last.goalsAgainst] : [last.goalsAgainst, last.goalsFor];
  const scorers = (us(last)?.players ?? []).filter((p) => p.goals).map((p) => esc(p.name) + (p.goals > 1 ? ` ${p.goals}` : "")).join(", ");
  const goals = playerStats(list).filter((p) => p.goals).sort((x, y) => y.goals - x.goals || x.apps - y.apps).slice(0, 5);
  const top = goals[0]?.goals || 1;
  const spect = last.info?.spectators ? ` · ${fmt.format(last.info.spectators)} åskådare` : "";

  return `
  <section class="hero"><div class="hc in" aria-hidden="true"><div class="crest-box"><svg class="trail" viewBox="0 0 100 40" preserveAspectRatio="none"><path d="M2 14 C 22 30, 44 30, 62 20 S 90 10, 100 14"/></svg><img class="bernie" src="assets/bernie.png" alt=""><img class="crest" src="assets/logo.png" alt=""></div></div><div class="page grid">
    <div class="kicker">${res(last.result)}<span><b>Senaste match</b> · ${comp(last)} · ${longDay(last.date)}${spect}</span></div>
    <div class="score num" aria-label="Resultat ${hg}–${ag}">${hg}–${ag}</div>
    <div class="teams">
      <p class="vs">${hg > ag ? `<strong>${h}</strong>` : h}<br>${ag > hg ? `<strong>${a}</strong>` : a}</p>
      ${scorers ? `<p class="goals">Mål: <span>${scorers}</span></p>` : `<p class="goals" aria-hidden="true">&nbsp;</p>`}
    </div>
  </div></section>
  <div class="page">
    <section class="band">
      <div class="head"><h2>Säsongen hittills</h2><div class="sum"><b>${s.played}</b> ${s.played === 1 ? "match" : "matcher"} · <b>${s.points}</b> poäng · mål <b class="num">${s.gf}–${s.ga}</b></div></div>
      ${strip(P)}
    </section>
    <section class="lower grid">
      <div class="col main">
        <h2>Senaste matcherna</h2>${P.slice(-6).reverse().map((m) => row(m)).join("")}
        <p><a href="#matcher">Alla matcher med laguppställningar</a></p>
        ${upcoming.length ? `<h2>Kommande</h2>${upcoming.slice(0, 4).map((m) => row(m, false, true)).join("")}` : ""}
      </div>
      <aside class="col side">
        ${upcoming.length ? nextMatch(upcoming[0]) : ""}<h3>Form, senaste fem</h3>
        <div class="form">${P.slice(-5).map((m) => res(m.result)).join("")}</div>
        <h3>Säsongen</h3>
        <div class="figs">
          <div class="fig"><b class="num">${s.V}–${s.O}–${s.F}</b><span>vinst–oavgjort–förlust</span></div>
          <div class="fig"><b class="num">${fmt1.format(s.gf / s.played)}</b><span>mål per match</span></div>
          <div class="fig"><b class="num">${fmt.format(cupWins)}</b><span>${cupWins === 1 ? "cupvinst" : "cupvinster"}</span></div>
          <div class="fig"><b class="num">${s.specMax ? fmt.format(s.specMax) : "–"}</b><span>publikrekord, hemma</span></div>
        </div>
        <h3>Skytteliga</h3>
        ${goals.length ? goals.map((p) => `<div class="scorer"><span>${esc(p.name)}</span><b class="num">${p.goals}</b><i style="--w:${(100 * p.goals) / top}%"></i></div>`).join("") : `<p class="empty">Inga mål än.</p>`}
      </aside>
    </section>
  </div>`;
}


function nextMatch(m) {
  return `<h3>Nästa match</h3><div class="nside">
    <div class="o">${esc(m.opponent)}</div>
    <div class="meta">${cap(wday(m.date))} ${day(m.date)} kl. ${m.date.slice(11, 16)} · ${untilText(m.date)}</div>
    <div class="meta">${m.home ? "Hemma" : "Borta"} · ${m.category === "cup" ? "Cup" : CAT_LONG[m.category]}</div></div>`;
}

function beforeSeason(upcoming) {
  const start = data.config.season_start;
  const next = upcoming[0];
  const ages = data.squad.map((p) => p.age).filter(Boolean);
  const title = start ? longDay(start) : "Snart";
  const lead = next
    ? `Första matchen: <strong>${esc(next.opponent)}</strong>, ${next.home ? "hemma" : "borta"} ${longDay(next.date)}.`
    : "Resultat, form och skytteliga visas här när den första U21-matchen är spelad.";
  return `
  <section class="hero pre"><div class="hc in" aria-hidden="true"><div class="crest-box"><svg class="trail" viewBox="0 0 100 40" preserveAspectRatio="none"><path d="M2 14 C 22 30, 44 30, 62 20 S 90 10, 100 14"/></svg><img class="bernie" src="assets/bernie.png" alt=""><img class="crest" src="assets/logo.png" alt=""></div></div><div class="page grid">
    <div class="kicker"><span><b>${start ? "U21-säsongen börjar" : "U21-säsongen"}</b>${state.cat === "all" ? "" : ` · ${CAT_LONG[state.cat]}`}</span></div>
    <div class="score date">${title}</div>
    <div class="teams"><p class="lead">${lead}</p></div>
  </div></section>
  <div class="page">
    <section class="lower grid">
      <div class="col main">
        <h2>Kommande matcher</h2>
        ${upcoming.length ? upcoming.slice(0, 8).map((m) => row(m)).join("") : `<p class="empty">Inga kommande U21-matcher hittades än.</p>`}
      </div>
      <aside class="col side">
        <h3>Truppen</h3>
        <div class="figs">
          <div class="fig"><b class="num">${data.squad.length}</b><span>spelare, högst ${data.config.max_age} år</span></div>
          <div class="fig"><b class="num">${ages.length ? fmt1.format(ages.reduce((t, a) => t + a, 0) / ages.length) : "–"}</b><span>år i snitt</span></div>
        </div>
        <a class="more" href="#spelare">Se hela truppen</a>
      </aside>
    </section>
  </div>`;
}

// ---------- Matcher ----------

function matchDetail(m) {
  if (!m.played) return `<div class="detail"><p class="meta">Matchen är inte spelad än.</p></div>`;
  if (!m.info) return `<div class="detail"><p class="meta">Matchdetaljerna är inte hämtade än.</p></div>`;
  const tid = data.team.id;
  const ev = m.stats?.events ?? [];
  const subsIn = new Map(ev.filter((e) => e.type === "sub").map((e) => [Number(e.pid), e.min]));
  const subsOut = new Map(ev.filter((e) => e.type === "sub").map((e) => [Number(e.out), e.min]));
  const ps = m.stats?.players ?? {};
  // Målvakt, backar, mittfält, anfall och sist avbytare (roll ur startformationen). Utan statistik: MZ:s ordning.
  const ORDER = { gk: 0, def: 1, mid: 2, fwd: 3, sub: 4 };
  const byRole = (list) => [...list].sort((x, y) => (ORDER[ps[x.id]?.role] ?? 2) - (ORDER[ps[y.id]?.role] ?? 2));
  const ROLE = { gk: "Målvakt", def: "Back", mid: "Mittfältare", fwd: "Anfallare" };
  // Formation backar-mittfältare-anfallare ur startelvans roller, t.ex. 4-3-3.
  const formation = (t) => {
    const c = { def: 0, mid: 0, fwd: 0 };
    for (const p of t.players) { const r = ps[p.id]?.role; if (r in c) c[r]++; }
    return c.def + c.mid + c.fwd ? `${c.def}-${c.mid}-${c.fwd}` : "";
  };
  const side = (t) => `<div><h4>${crest(t.id, "small")}<span class="tn">${t.id === tid ? NAME() : esc(t.name)}${formation(t) ? `<span class="fm">(${formation(t)})</span>` : ""}</span><span class="num">${t.goals}</span></h4><ul>${byRole(t.players).map((p) => {
    const r = ps[p.id]?.role;
    const bits = [];
    if (p.goals) bits.push(GOAL.repeat(p.goals));
    if (p.own) bits.push("självmål");
    if (ps[p.id]?.assists) bits.push(`${ps[p.id].assists} assist`);
    if (p.yellow) bits.push('<span class="card y" title="Gult kort"></span>');
    if (p.red) bits.push('<span class="card r" title="Rött kort"></span>');
    if (subsIn.has(p.id)) bits.push(`in ${subsIn.get(p.id)}’`);
    if (subsOut.has(p.id)) bits.push(`ut ${subsOut.get(p.id)}’`);
    return `<li><span class="no num">${p.shirt ?? ""}</span><span>${esc(p.name)}${ROLE[r] ? `<small class="role">${ROLE[r]}</small>` : ""}</span><span class="ev">${bits.join(" ")}</span></li>`;
  }).join("")}</ul></div>`;
  const [a, b] = [...m.info.teams].sort((x) => (x.id === tid ? -1 : 1));
  const st = m.stats?.teams;
  return `<div class="detail">
    <p class="meta">${comp(m)} · ${longDay(m.date)}${m.info.spectators ? ` · ${fmt.format(m.info.spectators)} åskådare` : ""} · ${GOAL} mål ·
      <a href="https://www.managerzone.com/?p=match&amp;sub=result&amp;mid=${m.id}" target="_blank" rel="noopener">Öppna i ManagerZone</a></p>
    <div class="lineups">${side(a)}${side(b)}</div>
    ${st ? compare(st[a.id] ?? {}, st[b.id] ?? {}, NAME(), esc(b.name)) : ""}
  </div>`;
}

function matchesView() {
  const list = inCat().slice().sort((a, b) => b.date.localeCompare(a.date));
  const s = summarize(list);
  if (!list.length) return `<div class="page"><p class="empty" style="margin:44px 0 60px">Inga U21-matcher den här säsongen än.</p></div>`;
  const months = [];
  for (const m of list) {
    const k = monthName(m.date);
    if (months.at(-1)?.k !== k) months.push({ k, ms: [] });
    months.at(-1).ms.push(m);
  }
  return `<div class="page">
    <div class="intro">
      <div class="big num">${s.played}<small>${s.played === 1 ? "spelad match" : "spelade matcher"}</small></div>
      ${s.played ? `<div class="big num">${s.V}–${s.O}–${s.F}<small>vinst–oavgjort–förlust</small></div><div class="big num">${s.gf}–${s.ga}<small>mål</small></div>` : ""}
    </div>
    ${months.map(({ k, ms }, i) => `<section class="month"><div class="head"><h2>${cap(k)}</h2>${i === 0 ? `<div class="sum">Klicka på en match för laguppställningar</div>` : ""}</div>
      ${ms.map((m) => `<details class="match" data-id="${m.id}"${state.open === String(m.id) ? " open" : ""}><summary>${row(m, true)}</summary></details>`).join("")}</section>`).join("")}
  </div>`;
}

// ---------- Spelare ----------

const COLS = [["shirt", "Nr", "l"], ["name", "Spelare", "l"], ["age", "Ålder"], ["apps", "Matcher"], ["goals", "Mål"],
  ["assists", "Assist", "stats"], ["points", "Poäng", "stats"], ["shots", "Skott", "stats"], ["passPct", "Passning %", "stats"], ["yellow", "Gula"], ["red", "Röda"]];

function playersView() {
  const list = inCat();
  const hasStats = list.some((m) => m.stats);
  const cols = COLS.filter(([, , t]) => t !== "stats" || hasStats);
  const all = playerStats(list);
  // Lagets summor räknas på alla spelare i urvalet; listan visar bara spelare från 18 år.
  const sum = (k) => all.reduce((t, p) => t + (p[k] || 0), 0);
  const passes = sum("passes"), lost = sum("lost");
  const teamPass = passes + lost ? Math.round((passes / (passes + lost)) * 100) : null;
  // Målprocent: mål / skott, bara i matcher där MZ:s statistik finns.
  let shots = 0, shotGoals = 0;
  for (const m of playedOf(list)) {
    const t = m.stats?.teams?.[data.team.id];
    if (t) { shots += (t.shotsOnGoal || 0) + (t.shotsWide || 0); shotGoals += m.goalsFor; }
  }
  const conv = shots ? Math.round((shotGoals / shots) * 100) : null;
  const ps = all.filter((p) => (p.inSquad || p.apps) && !(p.age < 18));
  // Saknas kolumnen (t.ex. Poäng utan matchstatistik) sorteras på mål i stället.
  const shown = cols.some(([k]) => k === state.sort.key);
  const key = shown ? state.sort.key : "goals", dir = shown ? state.sort.dir : -1;
  ps.sort((a, b) => {
    const x = a[key], y = b[key];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === "string" ? x.localeCompare(y, "sv") : x - y) * dir || (b.apps - a.apps) || ((a.shirt ?? 999) - (b.shirt ?? 999));
  });
  const cell = (p, k) => {
    const v = p[k];
    if (k === "name") {
      if (p.inSquad) return `${esc(v)}${p.injury ? '<span class="tag">skadad</span>' : ""}`;
      const s = data.sold?.[p.id];
      if (!s) return `${esc(v)}<span class="tag">lämnat</span>`;
      const tip = [s.date && longDay(s.date), s.price != null && `för ${fmt.format(s.price)} ${CURRENCY[data.team.currency] ?? data.team.currency ?? ""}`.trim()].filter(Boolean).join(" ");
      return `${esc(v)}<span class="tag sold"${tip ? ` tabindex="0" data-tip="Såld ${esc(tip)}" aria-label="Såld ${esc(tip)}"` : ""}>Såld</span>`;
    }
    if (v == null) return "–";
    if (k === "passPct") return `${fmt.format(v)} %`;
    return typeof v === "number" ? fmt.format(v) : esc(v);
  };
  // Spelare som lämnat truppen (sålda) står i en egen grupp under de som är kvar.
  const tr = (p) => `<tr class="${p.apps ? "" : "zero"}${p.inSquad ? "" : " gone"}">${cols.map(([k, , a]) => `<td class="${a === "l" ? "l" : ""} ${k === "name" ? "name" : ""} ${k === "shirt" ? "no" : ""} ${k === key ? "on" : ""}">${cell(p, k)}</td>`).join("")}</tr>`;
  const gone = ps.filter((p) => !p.inSquad);
  return `<div class="page">
    <div class="intro"><div class="big num">${teamPass == null ? "–" : `${fmt.format(teamPass)} %`}<small>passningar som lyckats</small></div><div class="big num">${conv == null ? "–" : `${fmt.format(conv)} %`}<small>av skotten blev mål</small></div><div class="big num">${fmt.format(sum("yellow"))}<small>gula kort</small></div><div class="big num">${fmt.format(sum("red"))}<small>röda kort</small></div></div>
    <div class="table-scroll"><table class="players num">
      <thead><tr>${cols.map(([k, l, a]) => `<th class="${a === "l" ? "l" : ""}" ${k === key ? `aria-sort="${dir < 0 ? "descending" : "ascending"}"` : ""}><button data-sort="${k}">${l}${k === key ? (dir < 0 ? " ▼" : " ▲") : ""}</button></th>`).join("")}</tr></thead>
      <tbody>${ps.filter((p) => p.inSquad).map(tr).join("")}${gone.length ? `<tr class="grp"><td colspan="${cols.length}">Sålda under säsongen</td></tr>${gone.map(tr).join("")}` : ""}</tbody>
    </table></div>
  </div>`;
}

// ---------- Taktik ----------
// Sätter ihop tre taktiktavlor ur sparade taktiker (tactics/*.xml) till en taktik att klistra in i ManagerZone.
// Bara positioner: sidan fyller själv i elva spelare ur dagens trupp, så taktiken aldrig saknar en spelare.

const TK_STYLE = { wings: "kantspel", shortpass: "kortpass", longball: "långa bollar", offensive: "offensiv", defensive: "defensiv", normal: "normal" };
const tkStyle = (t) => [TK_STYLE[t.tactics] ?? t.tactics, TK_STYLE[t.playstyle] ?? t.playstyle].filter(Boolean).join(", ");

// De elva platserna på tavla b: målvakten först, sedan bakifrån (högst y) och från vänster.
const tkSlots = (t, b) => t.players.map((p) => ({ key: p.key, gk: p.gk, x: p.b[b][0], y: p.b[b][1] }))
  .sort((u, v) => (v.gk - u.gk) || (v.y - u.y) || (u.x - v.x));

// Lagen man kan skapa taktiker för, med sina truppar. Saknas de i datan används den egna U21-truppen.
const tkTeams = () => (data.tacticSquads?.length ? data.tacticSquads : [{ id: data.team.id, name: data.team.name, players: data.squad }]);
const tkSquad = () => tkTeams().find((t) => String(t.id) === String(state.tkTeam))?.players ?? [];

// Elva spelare ur det valda lagets trupp i listans ordning (tröjnummer), utan skadade. Den första står i mål.
const tkEleven = () => [...tkSquad()].sort((a, b) => (a.shirt ?? 999) - (b.shirt ?? 999)).filter((p) => !p.injury).slice(0, 11);

function tkCombine() {
  const T = data.tactics, pk = state.tk;
  const base = tkSlots(T[pk[0].i], pk[0].b), warn = [];
  // Samma taktik: platserna följer sitt id mellan tavlorna. Olika taktiker: paras i ordningen ovan.
  const boards = pk.map((p, n) => {
    const s = tkSlots(T[p.i], p.b);
    if (s.length !== 11) warn.push(`Tavla ${n + 1}: taktiken har ${s.length} spelare på planen, inte 11.`);
    if (n === 0) return s;
    if (p.i === pk[0].i) return base.map((q) => s.find((r) => r.key === q.key) ?? q);
    return base.map((q, k) => s[k] ?? q);
  });
  const eleven = tkEleven();
  if (eleven.length < 11) warn.push(`Bara ${eleven.length} spelare utan skada finns i truppen.`);
  const players = base.map((_, k) => ({ pos: k === 0 ? "goalie" : "normal", player: eleven[k], b: boards.map((bd) => bd[k]) }));
  return { team: T[pk[0].i].team, players, warn };
}

function tkXml({ team, players }) {
  const at = (o) => Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}="${esc(v)}"`).join(" ");
  return `<?xml version="1.0" ?>\n<SoccerTactics>\n\t<Team ${at(team)} />\n` + players.map((p, k) => `\t<Pos ${at({ pos: p.pos, pid: p.player?.id,
    x: p.b[0].x, y: p.b[0].y, x1: p.b[1].x, y1: p.b[1].y, x2: p.b[2].x, y2: p.b[2].y, pt: k + 1, fk: k + 1 })} />`).join("\n") + "\n</SoccerTactics>\n";
}

// Planen: MZ:s tavla är 0–215 bred och 0–330 hög, eget mål nederst.
function tkPitch(players, n, trail) {
  const W = 215, H = 330;
  const ln = (s) => `<${s.replace(/^(\w+)/, '$1 class="ln"')}/>`;
  const lines = [`rect x="0" y="0" width="${W}" height="${H}"`, `line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}"`, `circle cx="${W / 2}" cy="${H / 2}" r="27"`,
    `rect x="${W / 2 - 60}" y="0" width="120" height="50"`, `rect x="${W / 2 - 27}" y="0" width="54" height="17"`,
    `rect x="${W / 2 - 60}" y="${H - 50}" width="120" height="50"`, `rect x="${W / 2 - 27}" y="${H - 17}" width="54" height="17"`].map(ln).join("");
  let moves = "";
  const dots = players.map((p) => {
    const { x, y } = p.b[n];
    if (trail) { const o = p.b[n - 1]; if (Math.hypot(o.x - x, o.y - y) > 4) moves += `<line class="moved" x1="${o.x}" y1="${o.y}" x2="${x}" y2="${y}"/><circle class="ghost" cx="${o.x}" cy="${o.y}" r="8.5"/>`; }
    const last = String(p.player?.name ?? "").split(" ").slice(-1)[0];
    return `<g class="p${p.pos === "goalie" ? " gk" : ""}"><circle cx="${x}" cy="${y}" r="9"/><text class="no" x="${x}" y="${y}">${p.player?.shirt ?? ""}</text><text class="nm" x="${x}" y="${y + 17}">${esc(last)}</text></g>`;
  }).join("");
  return `<svg class="pitch" viewBox="-10 -10 ${W + 20} ${H + 28}" role="img" aria-label="Tavla ${n + 1}">${lines}${moves}${dots}</svg>`;
}

function tacticsView() {
  const T = data.tactics ?? [];
  const add = `<form class="tk-add" id="tk-add">
      <label for="tk-nm">Namn</label><input type="text" id="tk-nm" placeholder="T.ex. Kantspel offensiv" required>
      <label for="tk-xml">Taktik från ManagerZone</label><textarea id="tk-xml" placeholder="Klistra in taktikens XML här" required></textarea>
      <button class="btn" type="submit">Spara i repot</button>
      <p class="note">GitHub öppnas med filen ifylld, utan spelar-id. Tryck <b>Commit changes</b>, så finns taktiken här inom några minuter.</p>
      <p class="note err" id="tk-err" hidden></p>
    </form>`;
  const list = `<ul class="tk-list">${T.map((t) => `<li><span class="t">${esc(t.name)}</span><span class="m">${esc(tkStyle(t.team))}</span></li>`).join("")}</ul>`;
  if (!T.length) return `<div class="page tk"><section><div class="head"><h2>Sparade taktiker</h2></div><div class="tk-saved"><p class="empty">Inga taktiker sparade än.</p>${add}</div></section></div>`;
  // Inga taktiker är valda från början; den färdiga taktiken visas när alla tre tavlorna har en.
  const teams = tkTeams(), team = teams.find((t) => String(t.id) === String(state.tkTeam));
  const teamPick = `<div class="tk-team" role="group" aria-label="Lag">${teams.map((t) => `<button type="button" class="btn${team === t ? "" : " ghost"}" data-tkteam="${esc(t.id)}" aria-pressed="${team === t}">${esc(t.name ?? t.id)}</button>`).join("")}</div>`;
  const ready = !!team && state.tk.every((p) => T[p.i]);
  const res = ready ? tkCombine() : null;
  const shown = (n) => (res ? res.players : T[state.tk[n].i] ? tkSlots(T[state.tk[n].i], state.tk[n].b).map((s, k) => ({ pos: s.gk ? "goalie" : "normal", player: tkEleven()[k], b: [s, s, s] })) : []);
  return `<div class="page tk">
    <p class="lede">Välj lag och sedan en sparad taktik för varje taktiktavla. Sidan fyller i elva spelare ur lagets trupp, så den färdiga taktiken kan klistras in direkt i ManagerZone. Bara positioner; byten och andra regler görs i ManagerZone.</p>
    <section><div class="head"><h2>Lag</h2></div><p class="tk-q">Vilket lag gäller taktiken? Spelarna fylls i ur det lagets trupp.</p>${teamPick}</section>
    ${team ? `    <section><div class="head"><h2>Taktiktavlor</h2></div>
      <div class="tk-boards">${state.tk.map((p, n) => `<div class="tk-board">
        <span class="bn">Tavla ${n + 1}</span>
        <div class="tk-pick"><select data-tk="${n}" data-f="i" aria-label="Taktik för tavla ${n + 1}"><option value="-1"${p.i < 0 ? " selected" : ""}>Välj taktik</option>${T.map((t, i) => `<option value="${i}"${i === p.i ? " selected" : ""}>${esc(t.name)}</option>`).join("")}</select></div>
        ${tkPitch(shown(n), res ? n : 0, !!res && n > 0)}
        ${n && res ? '<p class="src">Streckad ring = var spelaren stod på tavlan innan.</p>' : ""}
      </div>`).join("")}</div>
    </section>
    ${res ? `    <section><div class="head"><h2>Färdig taktik</h2></div>
      <div class="tk-result">
        <div><textarea id="tk-out" readonly aria-label="Färdig taktik som XML">${esc(tkXml(res))}</textarea>
          <div class="btns"><button class="btn" id="tk-copy" type="button">Kopiera</button><button class="btn ghost" id="tk-dl" type="button">Ladda ner .xml</button></div></div>
        <div><h4 class="cap">Kontroll</h4><ul class="tk-check">
          <li><span class="ok">✓</span>Elva spelare ur ${esc(team.name ?? "truppen")}, nummer ${res.players[0].player?.shirt ?? 1} i mål</li>
          <li><span class="ok">✓</span>Lagets inställningar från tavla 1: ${esc(tkStyle(res.team))}</li>
          ${res.warn.map((w) => `<li><span class="warn">!</span>${esc(w)}</li>`).join("")}</ul>
          <h4 class="cap">Spelarna i taktiken</h4><p class="tk-who">${res.players.map((p) => esc(p.player?.name ?? "–")).join(", ")}</p></div>
      </div>
    </section>` : `<section><div class="head"><h2>Färdig taktik</h2></div><p class="empty">Välj en taktik för alla tre tavlorna, så visas den färdiga taktiken här.</p></section>`}
    ` : ""}
    <section><div class="head"><h2>Sparade taktiker</h2></div><div class="tk-saved">${list}${add}</div></section>
  </div>`;
}

// Den sparade filen: lagets inställningar och de elva positionerna på taktikens första tavla (x, y), utan spelar-id.
function tkStrip(xml) {
  const doc = new DOMParser().parseFromString(xml.trim(), "text/xml");
  const root = doc.querySelector("SoccerTactics");
  if (!root || doc.querySelector("parsererror")) throw new Error("Det ser inte ut som en taktik från ManagerZone.");
  const pos = [...root.querySelectorAll("Pos")];
  if (!pos.length) throw new Error("Taktiken har inga spelare på planen.");
  const t = root.querySelector("Team");
  const at = (e, ks) => ks.filter((k) => e?.hasAttribute(k)).map((k) => `${k}="${esc(e.getAttribute(k))}"`).join(" ");
  return `<?xml version="1.0" ?>\n<SoccerTactics>\n\t<Team ${at(t, ["tactics", "playstyle", "aggression"])} />\n` +
    pos.map((e, k) => `\t<Pos ${at(e, ["pos"])} pid="p${k + 1}" ${at(e, ["x", "y"])} />`).join("\n") + "\n</SoccerTactics>\n";
}

document.addEventListener("change", (e) => {
  const s = e.target.closest("select[data-tk]");
  if (!s) return;
  state.tk[+s.dataset.tk][s.dataset.f] = +s.value;
  render();
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tkteam]");
  if (!b) return;
  state.tkTeam = b.dataset.tkteam;
  render();
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "tk-add") return;
  e.preventDefault();
  const err = $("#tk-err");
  let body;
  try { body = tkStrip($("#tk-xml").value); err.hidden = true; } catch (x) { err.textContent = x.message; err.hidden = false; return; }
  const name = $("#tk-nm").value.trim().replace(/[\\/:*?"<>|]/g, "-");
  window.open(`https://github.com/KrisSj/u21stats/new/main/tactics?filename=${encodeURIComponent(name + ".xml")}&value=${encodeURIComponent(body)}`, "_blank", "noopener");
});

// ---------- Rendering och händelser ----------

function render() {
  document.querySelectorAll(".views a").forEach((a) => (a.dataset.view === state.view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  $("#view").innerHTML = state.view === "matcher" ? matchesView() : state.view === "spelare" ? playersView() : state.view === "taktik" ? tacticsView() : overview();
  $(".sub").style.display = state.view === "taktik" ? "none" : ""; // tävlingsfiltret gäller inte taktik
  document.querySelectorAll("details.match[open]").forEach(fillDetail);
}

function fillDetail(d) {
  if (d.querySelector(".detail")) return;
  d.insertAdjacentHTML("beforeend", matchDetail(data.matches.find((m) => String(m.id) === d.dataset.id)));
}

function route() {
  const v = location.hash.slice(1);
  state.view = VIEWS.includes(v) ? v : "oversikt";
  if (data) { render(); window.scrollTo(0, 0); }
}

document.addEventListener("click", (e) => {
  if (e.target.id === "tk-copy") { navigator.clipboard.writeText($("#tk-out").value).then(() => { e.target.textContent = "Kopierad"; setTimeout(() => (e.target.textContent = "Kopiera"), 1500); }); return; }
  if (e.target.id === "tk-dl") { const l = document.createElement("a"); l.href = URL.createObjectURL(new Blob([$("#tk-out").value], { type: "text/xml" })); l.download = "taktik.xml"; l.click(); return; }
  const f = e.target.closest(".sub button");
  if (f) {
    state.cat = f.dataset.cat;
    document.querySelectorAll(".sub button").forEach((b) => b.setAttribute("aria-pressed", String(b === f)));
    render();
  }
  const th = e.target.closest("button[data-sort]");
  if (th) {
    const k = th.dataset.sort;
    state.sort = state.sort.key === k ? { key: k, dir: -state.sort.dir } : { key: k, dir: ["name", "shirt", "age"].includes(k) ? 1 : -1 };
    render();
  }
});
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (!d.classList?.contains("match")) return;
  if (d.open) { state.open = d.dataset.id; fillDetail(d); }
  else if (state.open === d.dataset.id) state.open = null;
}, true);
window.addEventListener("hashchange", route);

// Demoläge (?demo i adressen): lägger till påhittade kommande matcher för designarbete.
// Datan på servern ändras inte och vanliga besökare ser inget av detta.
const DEMO = new URLSearchParams(location.search).has("demo");
function addDemo(d) {
  const seen = new Map();
  for (const m of d.matches) if (m.played && !seen.has(m.opponentId)) seen.set(m.opponentId, m);
  const opps = [...seen.values()];
  if (!opps.length) return;
  const iso = (n, t) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")} ${t}`; };
  [3, 6, 9, 12, 15].forEach((n, i) => {
    const o = opps[i % opps.length];
    d.matches.push({ ...o, id: -1 - i, date: iso(n, o.category === "cup" ? "22:00" : "13:30"), home: i % 2 === 0, played: false,
      goalsFor: null, goalsAgainst: null, result: null, demo: true });
  });
}

fetch("config.json", { cache: "no-cache" }).then((r) => r.json()).then((c) => {
  cupWins = Number(c.cup_wins) || 0;
  if (data) route();
}).catch(() => {});

fetch("data/bundle.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
  .then((d) => {
    data = d;
    if (DEMO) { addDemo(d); $("#demo").hidden = false; }
    route();
  })
  .catch((err) => {
    $("#view").innerHTML = `<div class="page"><p class="empty" style="margin:44px 0">Kunde inte läsa datan (${esc(err.message)}).</p></div>`;
  });
