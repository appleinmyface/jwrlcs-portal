// Compute new MVP scores for the differentiated fixture with revised weights.
// Profiles (per game): goals, assists, saves, score, shots
// A: 3, 1, 1, 600, 8
// B: 1, 3, 2, 450, 5
// C: 1, 1, 4, 400, 4

const baseline = 5 / 17;

function adjShooting(goals, shots) {
  return (goals * 16 + 20 * baseline) / (shots * 16 + 20);
}
const adjA = adjShooting(3, 8);
const adjB = adjShooting(1, 5);
const adjC = adjShooting(1, 4);

// Team Impact Share per profile
// Per game team totals: score=1450, goals+assists=10, saves=7, shots=17
const tisA = (600 / 1450 + 4 / 10 + 1 / 7 + 8 / 17) / 4;
const tisB = (450 / 1450 + 4 / 10 + 2 / 7 + 5 / 17) / 4;
const tisC = (400 / 1450 + 2 / 10 + 4 / 7 + 4 / 17) / 4;

const pop = [
  { p: "A", goalsPerGame: 3, assistsPerGame: 1, savesPerGame: 1, scorePerGame: 600, shotsPerGame: 8, adj: adjA, tis: tisA },
  { p: "A", goalsPerGame: 3, assistsPerGame: 1, savesPerGame: 1, scorePerGame: 600, shotsPerGame: 8, adj: adjA, tis: tisA },
  { p: "B", goalsPerGame: 1, assistsPerGame: 3, savesPerGame: 2, scorePerGame: 450, shotsPerGame: 5, adj: adjB, tis: tisB },
  { p: "B", goalsPerGame: 1, assistsPerGame: 3, savesPerGame: 2, scorePerGame: 450, shotsPerGame: 5, adj: adjB, tis: tisB },
  { p: "C", goalsPerGame: 1, assistsPerGame: 1, savesPerGame: 4, scorePerGame: 400, shotsPerGame: 4, adj: adjC, tis: tisC },
  { p: "C", goalsPerGame: 1, assistsPerGame: 1, savesPerGame: 4, scorePerGame: 400, shotsPerGame: 4, adj: adjC, tis: tisC },
];

function hybrid(values, idx, direction) {
  const N = values.length;
  const v = values[idx];
  const mean = values.reduce((a, b) => a + b, 0) / N;
  let strictlyBelow = 0,
    equal = 0;
  for (const x of values) {
    if (x < v) strictlyBelow++;
    else if (x === v) equal++;
  }
  let percentile = (100 * (strictlyBelow + (equal - 1) / 2)) / (N - 1);
  if (direction === "lower") percentile = 100 - percentile;
  const magnitude =
    direction === "higher" ? (100 * v) / (v + mean) : (100 * mean) / (v + mean);
  return 0.25 * percentile + 0.75 * magnitude;
}

const W = {
  goalsPerGame: 0.2,
  assistsPerGame: 0.15,
  savesPerGame: 0.15,
  scorePerGame: 0.2,
  shotsPerGame: 0.075,
  adjustedShooting: 0.05,
  teamImpactShare: 0.175,
};

const metrics = [
  "goalsPerGame",
  "assistsPerGame",
  "savesPerGame",
  "scorePerGame",
  "shotsPerGame",
  "adjustedShooting",
  "teamImpactShare",
];
const directions = {
  goalsPerGame: "higher",
  assistsPerGame: "higher",
  savesPerGame: "higher",
  scorePerGame: "higher",
  shotsPerGame: "higher",
  adjustedShooting: "higher",
  teamImpactShare: "higher",
};

pop.forEach((c, i) => {
  let score = 0;
  const breakdown = {};
  for (const m of metrics) {
    const key =
      m === "adjustedShooting" ? "adj" : m === "teamImpactShare" ? "tis" : m;
    const allVals = pop.map((x) => x[key]);
    const h = hybrid(allVals, i, directions[m]);
    const contrib = W[m] * h;
    score += contrib;
    breakdown[m] = { hybrid: h, contrib };
  }
  console.log(`Profile ${c.p}: score=${score}`);
  if (i === 0) {
    console.log("  Breakdown (A):");
    for (const m of metrics) {
      console.log(`    ${m}: hybrid=${breakdown[m].hybrid}, contrib=${breakdown[m].contrib}`);
    }
  }
});
