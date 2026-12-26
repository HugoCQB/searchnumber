const MIN = 1;
const DEFAULT_MAX = 100;
const HARD_MAX = 1000000;

const state = {
  max: DEFAULT_MAX,
  target: null,
  current: null,
  attempts: 0,
  outcome: null, // null | "win" | "lose"
};

const el = {
  maxInput: document.getElementById("maxInput"),
  attemptsLabel: document.getElementById("attemptsLabel"),
  targetValue: document.getElementById("targetValue"),
  currentValue: document.getElementById("currentValue"),
  currentBox: document.getElementById("currentBox"),
  statusText: document.getElementById("statusText"),
  generateBtn: document.getElementById("generateBtn"),
  validateBtn: document.getElementById("validateBtn"),
  restartBtn: document.getElementById("restartBtn"),
};

function randInt(min, max) {
  const span = max - min + 1;
  if (window.crypto?.getRandomValues && span <= 0xffffffff) {
    const limit = 0xffffffff - (0xffffffff % span);
    const buf = new Uint32Array(1);
    let n;
    do {
      window.crypto.getRandomValues(buf);
      n = buf[0];
    } while (n >= limit);
    return min + (n % span);
  }
  return Math.floor(Math.random() * span) + min;
}

function clampMax(value) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return DEFAULT_MAX;
  return Math.min(HARD_MAX, Math.max(MIN, parsed));
}

function startGame() {
  state.max = clampMax(el.maxInput.value);
  el.maxInput.value = String(state.max);
  state.target = randInt(MIN, state.max);
  state.current = null;
  state.attempts = 0;
  state.outcome = null;
  el.statusText.textContent = "Tire un nombre.";
  render();
}

function render() {
  const finished = state.outcome !== null;
  el.attemptsLabel.textContent = String(state.attempts);
  el.targetValue.textContent = state.target ?? "—";
  el.currentValue.textContent = state.current ?? "—";
  el.currentBox.classList.toggle("is-win", state.outcome === "win");
  el.currentBox.classList.toggle("is-lose", state.outcome === "lose");
  el.generateBtn.disabled = finished;
  el.validateBtn.disabled = state.current === null || finished;
}

el.generateBtn.addEventListener("click", () => {
  if (state.outcome !== null) return;

  // Si le tirage précédent était déjà la cible et qu'on regénère, on l'a ratée : défaite.
  if (state.current === state.target) {
    state.outcome = "lose";
    el.statusText.textContent = `Perdu : tu as raté la cible en ${state.attempts} essai(s).`;
    render();
    return;
  }

  state.current = randInt(MIN, state.max);
  state.attempts += 1;
  el.statusText.textContent = "Vérifie si le tirage correspond.";
  render();
});

el.validateBtn.addEventListener("click", () => {
  if (state.current === null || state.outcome !== null) return;
  if (state.current === state.target) {
    state.outcome = "win";
    el.statusText.textContent = `Gagné en ${state.attempts} essai(s).`;
  } else {
    state.outcome = "lose";
    el.statusText.textContent = `Perdu après ${state.attempts} essai(s).`;
  }
  render();
});

el.restartBtn.addEventListener("click", startGame);

startGame();

