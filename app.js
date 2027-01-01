const ROLL_COOLDOWN_MS = 520;
const LB_COOLDOWN_MS = 2200;
const $ = (id) => document.getElementById(id);

const TAGS = ["Nova", "Fantom", "Vortex", "Kuro", "Blitz", "Echo", "Sable", "Rex", "Onyx", "Drift"];

const el = {
  max: $("maxInput"), goal: $("goalInput"), target: $("targetInput"),
  autoBtn: $("autoBtn"), soundBtn: $("soundBtn"),
  podium: $("podium"), tracker: document.querySelector(".tracker"),
  targetMeta: $("targetMeta"), targetBar: $("targetBar"),
  sparkLine: $("sparkLine"), streakBadge: $("streakBadge"),
  arena: $("arena"), floatLayer: $("floatLayer"), killfeed: $("killfeed"),
  arenaGrid: $("arenaGrid"), badge: $("badge"), aliveCount: $("aliveCount"),
  current: $("current"), subScore: $("subScore"),
  fullList: $("fullList"), fullModal: $("fullModal"),
  rollBtn: $("rollBtn"), rollCooldown: $("rollCooldown"), rollLabel: $("rollLabel"),
  restartBtn: $("restartBtn"), toggleAllBtn: $("toggleAllBtn"), closeModalBtn: $("closeModalBtn"),
  fxCanvas: $("fxCanvas"),
};

const fxCtx = el.fxCanvas.getContext("2d");
const particles = [];
let fxRaf = null, cdRaf = null, audioCtx = null, autoTimer = null;

const state = {
  max: 60, maxHp: 8, target: 7,
  current: null, winner: null, done: false, rolling: false,
  auto: false, sound: true, survivalStreak: 0,
  rollUntil: 0, lbUntil: 0,
  hp: [], eliminatedAt: [], names: [], feed: [],
  targetSeries: [8], seq: 0,
};

const clamp = (v, fallback, max = 400) => {
  const n = Number.parseInt(v, 10);
  return Number.isNaN(n) ? fallback : Math.min(max, Math.max(1, n));
};
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const playerName = (num) => `${TAGS[(num * 7) % TAGS.length]}-${num}`;

function resizeFx() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  el.fxCanvas.width = window.innerWidth * dpr;
  el.fxCanvas.height = window.innerHeight * dpr;
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function spawnConfetti(count, power = 1, palette = ["#ff3ec8", "#00f5ff", "#00ff88", "#ffe600", "#ff2a55"]) {
  const cx = window.innerWidth / 2, cy = window.innerHeight * 0.4;
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2, sp = (2.5 + Math.random() * 7) * power;
    particles.push({
      x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 3 * power,
      size: 4 + Math.random() * 6, color: palette[i % palette.length],
      rot: Math.random() * Math.PI * 2, vr: (Math.random() - .5) * .25,
      life: 1, decay: .014 + Math.random() * .015,
    });
  }
  if (!fxRaf) fxRaf = requestAnimationFrame(stepConfetti);
}

function stepConfetti() {
  fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy; p.vy += .22; p.vx *= .99; p.rot += p.vr; p.life -= p.decay;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    fxCtx.save(); fxCtx.globalAlpha = Math.max(0, p.life);
    fxCtx.translate(p.x, p.y); fxCtx.rotate(p.rot);
    fxCtx.fillStyle = p.color; fxCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * .65);
    fxCtx.restore();
  }
  fxRaf = particles.length ? requestAnimationFrame(stepConfetti) : null;
}

function sfx(type, tension = 0) {
  if (!state.sound) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  const now = audioCtx.currentTime, boost = 1 + Math.min(tension, 6) * .04;
  const tone = (f, d, kind = "triangle", vol = .1, delay = 0, endF = null) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = kind; o.frequency.setValueAtTime(f * boost, now + delay);
    if (endF) o.frequency.exponentialRampToValueAtTime(endF * boost, now + delay + d);
    g.gain.setValueAtTime(vol, now + delay); g.gain.exponentialRampToValueAtTime(.001, now + delay + d);
    o.connect(g).connect(audioCtx.destination); o.start(now + delay); o.stop(now + delay + d + .02);
  };
  if (type === "tick") tone(420, .028, "sine", .04);
  else if (type === "hit") tone(320, .1, "triangle", .1, 0, 180);
  else if (type === "crit") tone(520, .14, "sawtooth", .09, 0, 160);
  else if (type === "ko") [240, 150, 95].forEach((f, i) => tone(f, .18, "sawtooth", .11, i * .06));
  else if (type === "win") [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => tone(f, .32, "sawtooth", .1, i * .07));
}

function popup(text, kind = "") {
  const tag = document.createElement("div");
  tag.className = `float-pop ${kind}`.trim();
  tag.textContent = text;
  el.floatLayer.appendChild(tag);
  setTimeout(() => tag.remove(), 900);
}

function shakeScreen(power = 1) {
  document.body.classList.remove("shake");
  void document.body.offsetWidth;
  document.body.style.setProperty("--s", power);
  document.body.classList.add("shake");
}

function aliveNumbers() {
  const arr = [];
  for (let i = 0; i < state.max; i += 1) if (state.hp[i] > 0) arr.push(i + 1);
  return arr;
}

const ranked = () =>
  Array.from({ length: state.max }, (_, i) => ({
    num: i + 1,
    name: state.names[i],
    hp: state.hp[i],
    alive: state.hp[i] > 0,
    elim: state.eliminatedAt[i] ?? 0,
  })).sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (a.alive) return b.hp - a.hp || a.num - b.num;
    return b.elim - a.elim || a.num - b.num;
  });

function pushFeed(text, kind = "") {
  state.feed.unshift({ text, kind });
  state.feed = state.feed.slice(0, 8);
}

function buildGrid() {
  const frag = document.createDocumentFragment();
  for (let n = 1; n <= state.max; n += 1) {
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.dataset.num = String(n);
    cell.setAttribute("role", "listitem");
    cell.innerHTML = `<i class="fill"></i><b>${n}</b><small>${state.maxHp}♥</small>`;
    frag.appendChild(cell);
  }
  el.arenaGrid.replaceChildren(frag);
}

function updateGrid(leaderNum, hitNum = null) {
  for (const cell of el.arenaGrid.children) {
    const num = Number(cell.dataset.num);
    const hp = state.hp[num - 1] ?? 0;
    const alive = hp > 0;
    const pct = Math.max(0, Math.min(100, Math.round((hp / state.maxHp) * 100)));
    cell.style.setProperty("--p", `${pct}%`);
    cell.querySelector("small").textContent = alive ? `${hp}♥` : "KO";
    cell.classList.toggle("target", num === state.target);
    cell.classList.toggle("leader", alive && num === leaderNum && !state.done);
    cell.classList.toggle("danger", alive && hp === 1 && !state.done);
    cell.classList.toggle("dead", !alive && !state.done);
    cell.classList.toggle("win", state.done && num === state.winner);
    if (num === hitNum) {
      cell.classList.remove("hit");
      void cell.offsetWidth;
      cell.classList.add("hit");
      cell.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }
}

function renderPodium(list) {
  const medals = ["🥇", "🥈", "🥉"];
  el.podium.innerHTML = list.slice(0, 3).map((x, i) => `
    <div class="pod p${i + 1}">
      <span>${medals[i]} #${x.num} ${x.alive ? "" : "💀"}</span>
      <strong>${x.alive ? `${x.hp} ♥` : "ÉLIMINÉ"}</strong>
    </div>
  `).join("");
}

function renderTracker(list, aliveCount) {
  const rankIdx = list.findIndex((x) => x.num === state.target);
  const hp = state.hp[state.target - 1] ?? 0;
  const alive = hp > 0;
  const pct = Math.max(0, Math.min(100, Math.round((hp / state.maxHp) * 100)));
  el.tracker.classList.toggle("ko", !alive);
  el.targetMeta.textContent = alive
    ? `Rang #${rankIdx + 1} · ${hp}/${state.maxHp} ♥`
    : `ÉLIMINÉ · #${rankIdx + 1}`;
  el.targetBar.style.width = `${pct}%`;

  const pts = state.targetSeries.slice(-24);
  const maxY = Math.max(state.maxHp, ...pts, 1);
  el.sparkLine.setAttribute("points", pts.map((v, i) => {
    const x = pts.length === 1 ? 216 : (i / (pts.length - 1)) * 212 + 4;
    return `${x.toFixed(1)},${(23 - (v / maxY) * 19).toFixed(1)}`;
  }).join(" "));

  el.streakBadge.textContent = `SURVIE ${state.survivalStreak}`;
  el.streakBadge.classList.toggle("hot", aliveCount <= 5 && alive);
}

function renderCooldowns() {
  const now = performance.now();
  const rollRem = Math.max(0, state.rollUntil - now);
  const lbRem = Math.max(0, state.lbUntil - now);

  el.rollBtn.disabled = state.done || state.rolling || rollRem > 0;
  el.rollCooldown.style.transform = `scaleX(${Math.min(1, rollRem / ROLL_COOLDOWN_MS).toFixed(3)})`;
  el.rollLabel.textContent = state.done ? `Survivant : #${state.winner}` : rollRem > 0 ? `Frapper (${(rollRem / 1000).toFixed(1)}s)` : "Frapper";

  el.toggleAllBtn.disabled = lbRem > 0;
  el.toggleAllBtn.textContent = lbRem > 0 ? `Classement (${(lbRem / 1000).toFixed(1)}s)` : "Classement";

  if ((rollRem > 0 || lbRem > 0) && !state.done) cdRaf = requestAnimationFrame(renderCooldowns);
  else cdRaf = null;
}

function render(hitNum = null) {
  const list = ranked();
  const aliveCount = list.filter((x) => x.alive).length;
  const leader = list[0]?.alive ? list[0].num : null;

  renderPodium(list);
  renderTracker(list, aliveCount);
  updateGrid(leader, hitNum);

  el.killfeed.innerHTML = state.feed.map((f) => `<span class="kf-chip ${f.kind}">${f.text}</span>`).join("");
  el.aliveCount.textContent = `${aliveCount}/${state.max} vivants`;

  if (el.fullModal.open) {
    el.fullList.innerHTML = list.map((x, i) =>
      `<li class="row ${state.done && x.num === state.winner ? "win" : ""} ${!x.alive ? "dead" : ""}"><span>#${i + 1} · <strong>${x.num}</strong> ${x.name}</span><span>${x.alive ? `${x.hp} ♥` : "KO"}</span></li>`
    ).join("");
  }

  el.current.textContent = state.current ? `#${state.current}` : "—";
  const curHp = state.current ? (state.hp[state.current - 1] ?? 0) : 0;
  el.subScore.textContent = state.current ? (curHp > 0 ? `${curHp} ♥` : "KO") : `${state.maxHp} ♥`;
  el.arena.classList.toggle("endgame", !state.done && aliveCount <= 4);
  el.arena.classList.toggle("done", state.done);
  renderCooldowns();
}

function stopAuto() {
  state.auto = false;
  el.autoBtn.classList.remove("active");
  el.autoBtn.setAttribute("aria-pressed", "false");
  clearInterval(autoTimer);
  autoTimer = null;
}

function rollOnce() {
  if (state.done || state.rolling || performance.now() < state.rollUntil) return;
  const pool = aliveNumbers();
  if (pool.length <= 1) return;

  state.rolling = true;
  renderCooldowns();

  let ticks = 0;
  const tension = Math.max(0, 6 - pool.length);
  const timer = setInterval(() => {
    const preview = pool[randInt(0, pool.length - 1)];
    el.current.textContent = `#${preview}`;
    sfx("tick", tension);
    if (++ticks < 6) return;
    clearInterval(timer);

    const next = pool[randInt(0, pool.length - 1)];
    const idx = next - 1;
    state.seq += 1;
    const prevHp = state.hp[idx];
    const nextHp = Math.max(0, prevHp - 1);
    state.hp[idx] = nextHp;
    state.current = next;
    state.rolling = false;
    state.rollUntil = performance.now() + ROLL_COOLDOWN_MS;

    const targetHp = state.hp[state.target - 1] ?? 0;
    state.targetSeries.push(targetHp);
    if (targetHp > 0) state.survivalStreak += 1;

    const remaining = aliveNumbers();

    if (nextHp === 0) {
      state.eliminatedAt[idx] = state.seq;
      pushFeed(`💀 #${next} (${state.names[idx]}) éliminé`, "ko");
      sfx("ko", tension);
      spawnConfetti(26, .8, ["#ff2a55", "#ff3ec8", "#1a0b2e"]);
      shakeScreen(1.4);
      popup(`💀 #${next} KO`, "ko");
    } else if (nextHp === 1) {
      pushFeed(`⚠️ #${next} à 1 ♥ !`, "crit");
      sfx("crit", tension);
      popup(`⚠️ #${next} · 1 ♥`, "ko");
    } else {
      pushFeed(`⚔️ #${next} perd 1 ♥ (${nextHp} restants)`);
      sfx("hit", tension);
      popup(`-1 ♥ #${next}`);
    }

    if (remaining.length === 1) {
      state.done = true;
      state.winner = remaining[0];
      state.rollUntil = 0;
      stopAuto();
      pushFeed(`👑 #${state.winner} dernier survivant !`, "crit");
      sfx("win", 2);
      spawnConfetti(130, 1.5);
      shakeScreen(1.8);
      popup(`🏆 #${state.winner} SURVIT !`);
    } else if (remaining.length === 3) {
      pushFeed(`🔥 TOP 3 FINAL !`, "crit");
    }

    render(next);
    if (!cdRaf) cdRaf = requestAnimationFrame(renderCooldowns);
  }, 34);
}

function startGame() {
  stopAuto();
  state.max = clamp(el.max.value, 60);
  state.maxHp = clamp(el.goal.value, 8, 100);
  state.target = clamp(el.target.value, 7, state.max);
  el.max.value = state.max; el.goal.value = state.maxHp; el.target.value = state.target;

  state.current = null; state.winner = null; state.done = false; state.rolling = false;
  state.survivalStreak = 0; state.rollUntil = 0; state.lbUntil = 0; state.seq = 0;
  state.hp = Array(state.max).fill(state.maxHp);
  state.eliminatedAt = Array(state.max).fill(0);
  state.names = Array.from({ length: state.max }, (_, i) => playerName(i + 1));
  state.feed = [{ text: `⚔️ ${state.max} joueurs · ${state.maxHp} ♥ chacun` }];
  state.targetSeries = [state.maxHp];

  buildGrid();
  render();
}

el.rollBtn.addEventListener("click", rollOnce);
el.autoBtn.addEventListener("click", () => {
  if (state.auto) return stopAuto();
  state.auto = true; el.autoBtn.classList.add("active"); el.autoBtn.setAttribute("aria-pressed", "true");
  rollOnce();
  autoTimer = setInterval(() => (state.done ? stopAuto() : rollOnce()), ROLL_COOLDOWN_MS + 180);
});

el.target.addEventListener("change", () => {
  state.target = clamp(el.target.value, 7, state.max);
  el.target.value = state.target;
  state.targetSeries = [state.hp[state.target - 1] ?? 0];
  render();
});

el.soundBtn.addEventListener("click", () => {
  state.sound = !state.sound;
  el.soundBtn.textContent = state.sound ? "🔊" : "🔇";
  el.soundBtn.setAttribute("aria-pressed", String(state.sound));
});

el.max.addEventListener("change", startGame);
el.goal.addEventListener("change", startGame);
el.restartBtn.addEventListener("click", startGame);

el.toggleAllBtn.addEventListener("click", () => {
  if (performance.now() < state.lbUntil) return;
  state.lbUntil = performance.now() + LB_COOLDOWN_MS;
  render();
  el.fullModal.showModal();
  if (!cdRaf) cdRaf = requestAnimationFrame(renderCooldowns);
});

el.closeModalBtn.addEventListener("click", () => el.fullModal.close());
el.fullModal.addEventListener("click", (e) => { if (e.target === el.fullModal) el.fullModal.close(); });

window.addEventListener("resize", resizeFx);
resizeFx();
startGame();

