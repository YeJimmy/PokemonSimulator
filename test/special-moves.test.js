// Special-move behavior tests for the 24 moves that carry `power: null`.
// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  BATTLE_LEVEL,
  Battle,
  SPECIAL_MOVE_NAMES,
} = require("../src/battle.js");

const move = (name, kind, power = null, priority = 0, type = "normal") => ({
  name,
  type,
  kind,
  power,
  priority,
});

const TACKLE = move("Tackle", "physical", 80);
const SPECIAL_BLAST = move("Special Blast", "special", 100);
const GROWL = move("Growl", "status", 0);
const DRAGON_RAGE = move("Dragon Rage", "special", null, 0, "dragon");
const SEISMIC_TOSS = move("Seismic Toss", "physical", null, 0, "fighting");
const SUPER_FANG = move("Super Fang", "physical", null, 0, "normal");
const ENDEAVOR = move("Endeavor", "physical", null, 0, "normal");
const FINAL_GAMBIT = move("Final Gambit", "special", null, 0, "fighting");
const COUNTER = move("Counter", "physical", null, -5, "fighting");
const MIRROR_COAT = move("Mirror Coat", "special", null, -5, "psychic");
const METAL_BURST = move("Metal Burst", "physical", null, 0, "steel");
const FLAIL = move("Flail", "physical", null, 0, "normal");
const REVERSAL = move("Reversal", "physical", null, 0, "fighting");
const GYRO_BALL = move("Gyro Ball", "physical", null, 0, "steel");
const HEAVY_SLAM = move("Heavy Slam", "physical", null, 0, "steel");
const HEAT_CRASH = move("Heat Crash", "physical", null, 0, "fire");
const WRING_OUT = move("Wring Out", "special", null, 0, "normal");
const PUNISHMENT = move("Punishment", "physical", null, 0, "dark");
const BEAT_UP = move("Beat Up", "physical", null, 0, "dark");
const TRUMP_CARD = move("Trump Card", "special", null, 0, "normal");
const FLING = move("Fling", "physical", null, 0, "dark");
const NATURAL_GIFT = move("Natural Gift", "physical", null, 0, "normal");
const SPIT_UP = move("Spit Up", "special", null, 0, "normal");
const OHKO_MOVES = [
  move("Fissure", "physical", null, 0, "ground"),
  move("Guillotine", "physical", null, 0, "normal"),
  move("Horn Drill", "physical", null, 0, "normal"),
  move("Sheer Cold", "special", null, 0, "ice"),
];

const mk = ({
  name = "Mon",
  hp = 300,
  atk = 100,
  def = 100,
  spa = 100,
  spd = 100,
  spe = 100,
  moves = [TACKLE],
  weight = 100,
} = {}) => ({
  name,
  stats: { hp, attack: atk, defense: def, specialAttack: spa, specialDefense: spd, speed: spe },
  moves,
  weight,
  total: 0,
});

function withMockedRandom(values, fn) {
  const original = Math.random;
  let i = 0;
  Math.random = () => values[Math.min(i++, values.length - 1)];
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function withForbiddenRandom(fn) {
  const original = Math.random;
  Math.random = () => {
    throw new Error("Math.random must not be called");
  };
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function battlefield(player, enemy) {
  return new Battle([player], [enemy]);
}

function damageWith(moveObj, attacker, defender, context, random = [0.99, 1]) {
  const battle = battlefield(attacker, defender);
  return withMockedRandom(random, () =>
    battle.calculateDamage(battle.activeP, battle.activeE, moveObj, context)
  );
}

test("SPECIAL_MOVE_NAMES lists all 24 null-power moves handled by the engine", () => {
  assert.equal(SPECIAL_MOVE_NAMES.size, 24);
});

test("fixed-damage moves bypass stats and randomness", () => {
  const attacker = mk({ hp: 500, atk: 1, spa: 1 });
  const defender = mk({ hp: 300, def: 999, spd: 999 });
  const battle = battlefield(attacker, defender);
  const a = battle.activeP;
  const d = battle.activeE;

  withForbiddenRandom(() => {
    assert.deepEqual(battle.calculateDamage(a, d, DRAGON_RAGE), {
      damage: 40,
      isCrit: false,
    });
    assert.deepEqual(battle.calculateDamage(a, d, SEISMIC_TOSS), {
      damage: BATTLE_LEVEL,
      isCrit: false,
    });
  });

  d.currentHp = 301;
  assert.deepEqual(battle.calculateDamage(a, d, SUPER_FANG), {
    damage: 150,
    isCrit: false,
  });
  d.currentHp = 1;
  assert.deepEqual(battle.calculateDamage(a, d, SUPER_FANG), {
    damage: 1,
    isCrit: false,
  });

  d.currentHp = 300;
  a.currentHp = 100;
  assert.deepEqual(battle.calculateDamage(a, d, ENDEAVOR), {
    damage: 200,
    isCrit: false,
  });
  a.currentHp = 300;
  assert.deepEqual(battle.calculateDamage(a, d, ENDEAVOR), {
    damage: 0,
    isCrit: false,
    failed: true,
  });

  a.currentHp = 220;
  assert.deepEqual(battle.calculateDamage(a, d, FINAL_GAMBIT), {
    damage: 220,
    isCrit: false,
    selfFaint: true,
  });
});

test("Final Gambit damages the target and faints the user, switching to backup", () => {
  const player = mk({ name: "Gambler", hp: 200, spe: 100, moves: [FINAL_GAMBIT] });
  const backup = mk({ name: "Backup", hp: 300, moves: [TACKLE] });
  const enemy = mk({ name: "Target", hp: 900, spe: 10, moves: [TACKLE] });
  const battle = new Battle([player, backup], [enemy]);

  const events = withMockedRandom([0.99, 1, 0.99, 1], () =>
    battle.takeTurn(FINAL_GAMBIT)
  );

  assert.equal(battle.activeE.currentHp, 700);
  assert.equal(battle.activeP.pokemon.name, "Backup");
  assert.ok(events.some((e) => e.type === "faint" && e.actor === "player"));
  assert.ok(events.some((e) => e.type === "switch" && e.side === "player"));
});

test("Counter returns double the last physical damage taken this turn", () => {
  const player = mk({ hp: 1000, moves: [COUNTER] });
  const enemy = mk({ hp: 900, atk: 100, def: 100, spe: 10, moves: [TACKLE] });
  const battle = battlefield(player, enemy);

  const events = withMockedRandom([0.99, 1], () => battle.takeTurn(COUNTER));

  // Enemy Tackle: floor(42*80*100/100/50)+2 = 69, Counter deals 138.
  assert.equal(battle.activeP.currentHp, 1000 - 69);
  assert.equal(battle.activeE.currentHp, 900 - 138);
  const counterEvent = events.find((e) => e.move === "Counter" && e.type === "attack");
  assert.equal(counterEvent.actor, "player");
  assert.equal(counterEvent.damage, 138);
});

test("Mirror Coat returns double the last special damage taken this turn", () => {
  const player = mk({ hp: 1000, moves: [MIRROR_COAT] });
  const enemy = mk({ hp: 900, spa: 100, spd: 100, spe: 10, moves: [SPECIAL_BLAST] });
  const battle = battlefield(player, enemy);

  withMockedRandom([0.99, 1], () => battle.takeTurn(MIRROR_COAT));

  // Enemy Special Blast: floor(42*100*100/100/50)+2 = 86, Mirror Coat deals 172.
  assert.equal(battle.activeE.currentHp, 900 - 172);
});

test("Metal Burst returns 1.5x the last damage taken this turn", () => {
  const player = mk({ hp: 1000, moves: [METAL_BURST] });
  // Faster enemy so Tackle lands before Metal Burst (priority 0) acts.
  const enemy = mk({ hp: 900, spe: 200, moves: [TACKLE] });
  const battle = battlefield(player, enemy);

  withMockedRandom([0.99, 1], () => battle.takeTurn(METAL_BURST));

  // Enemy Tackle deals 69; floor(69 * 1.5) = 103.
  assert.equal(battle.activeE.currentHp, 900 - 103);
});

test("Counter fails when the user was not hit this turn", () => {
  const player = mk({ hp: 1000, moves: [COUNTER] });
  const enemy = mk({ hp: 900, spe: 10, moves: [GROWL] });
  const battle = battlefield(player, enemy);

  const events = withForbiddenRandom(() => battle.takeTurn(COUNTER));

  const counterEvent = events.find((e) => e.move === "Counter");
  assert.equal(counterEvent.failed, true);
  assert.equal(counterEvent.damage, 0);
  assert.match(counterEvent.text, /failed/i);
  assert.equal(battle.activeE.currentHp, 900);
});

test("Flail and Reversal scale their power with the user's remaining HP", () => {
  // maxHp 48 makes the 48-based ratio exact: powers 200/150/100/80/40/20.
  const cases = [
    [2, 170],
    [3, 128],
    [6, 86],
    [17, 69],
    [33, 35],
    [48, 18],
  ];
  for (const moveObj of [FLAIL, REVERSAL]) {
    for (const [currentHp, expectedDamage] of cases) {
      const battle = battlefield(
        mk({ hp: 48, moves: [moveObj] }),
        mk({ hp: 300 })
      );
      battle.activeP.currentHp = currentHp;
      const result = withMockedRandom([0.99, 1], () =>
        battle.calculateDamage(battle.activeP, battle.activeE, moveObj)
      );
      assert.equal(
        result.damage,
        expectedDamage,
        `${moveObj.name} at ${currentHp}/48 HP`
      );
    }
  }
});

test("Gyro Ball scales with speed ratio and caps at 150", () => {
  const normal = damageWith(GYRO_BALL, mk({ spe: 100 }), mk({ spe: 50 }));
  assert.equal(normal.damage, 12); // floor(25*50/100)+1 = 13 power

  const capped = damageWith(GYRO_BALL, mk({ spe: 1 }), mk({ spe: 1000 }));
  assert.equal(capped.damage, 128); // power 150
});

test("Heavy Slam and Heat Crash scale with the weight ratio", () => {
  const cases = [
    [500, 100, 102], // 5x -> 120
    [400, 100, 86], // 4x -> 100
    [300, 100, 69], // 3x -> 80
    [200, 100, 52], // 2x -> 60
    [150, 100, 35], // 1.5x -> 40
    [100, 100, 18], // 1x -> 20
  ];
  for (const moveObj of [HEAVY_SLAM, HEAT_CRASH]) {
    for (const [attackerWeight, defenderWeight, expectedDamage] of cases) {
      const result = damageWith(
        moveObj,
        mk({ weight: attackerWeight }),
        mk({ weight: defenderWeight })
      );
      assert.equal(result.damage, expectedDamage, `${moveObj.name} ${attackerWeight}/${defenderWeight}`);
    }
  }
});

test("Wring Out scales with the target's remaining HP", () => {
  const battle = battlefield(mk(), mk({ hp: 400 }));
  battle.activeE.currentHp = 200;
  const half = withMockedRandom([0.99, 1], () =>
    battle.calculateDamage(battle.activeP, battle.activeE, WRING_OUT)
  );
  assert.equal(half.damage, 52); // power 60

  battle.activeE.currentHp = 1;
  const low = withMockedRandom([0.99, 1], () =>
    battle.calculateDamage(battle.activeP, battle.activeE, WRING_OUT)
  );
  assert.equal(low.damage, 2); // power min 1
});

test("Punishment is 60 power and Trump Card is 40 power", () => {
  assert.equal(damageWith(PUNISHMENT, mk(), mk()).damage, 52);
  assert.equal(damageWith(TRUMP_CARD, mk(), mk()).damage, 35);
});

test("Beat Up scales with base Attack and conscious party size", () => {
  const sneasel = mk({ atk: 289 }); // base Attack 95 -> 14 power per party member
  // Equal Attack/Defense keeps the standard formula ratio at 1.0 so the
  // expected damage isolates Beat Up's power scaling.
  assert.equal(
    damageWith(BEAT_UP, sneasel, mk({ def: 289 }), { partySize: 3 }).damage,
    37 // power 42
  );
  assert.equal(damageWith(BEAT_UP, sneasel, mk({ def: 289 })).damage, 13); // power 14
});

test("Fling, Natural Gift and Spit Up fail without their required resource", () => {
  for (const moveObj of [FLING, NATURAL_GIFT, SPIT_UP]) {
    assert.deepEqual(damageWith(moveObj, mk(), mk()), {
      damage: 0,
      isCrit: false,
      failed: true,
    });
  }
});

test("OHKO moves have a 30% chance to KO and otherwise miss", () => {
  for (const moveObj of OHKO_MOVES) {
    const hit = damageWith(moveObj, mk(), mk({ hp: 375 }), undefined, [0.29]);
    assert.deepEqual(hit, { damage: 375, isCrit: false });

    const miss = damageWith(moveObj, mk(), mk({ hp: 375 }), undefined, [0.3]);
    assert.deepEqual(miss, { damage: 0, isCrit: false, missed: true });
  }
});

test("missed OHKO and failed resource moves are reported in turn events", () => {
  const battle = battlefield(
    mk({ name: "Player", hp: 500, spe: 100, moves: [OHKO_MOVES[0], FLING] }),
    mk({ name: "Enemy", hp: 500, spe: 10, moves: [GROWL] })
  );

  const events = withMockedRandom([0.5], () => battle.takeTurn(OHKO_MOVES[0]));
  const missEvent = events.find((e) => e.actor === "player" && e.move === "Fissure");
  assert.equal(missEvent.missed, true);
  assert.match(missEvent.text, /missed/i);
  assert.equal(battle.activeE.currentHp, 500);

  const failedEvents = withForbiddenRandom(() => battle.takeTurn(FLING));
  const failEvent = failedEvents.find((e) => e.actor === "player" && e.move === "Fling");
  assert.equal(failEvent.failed, true);
  assert.match(failEvent.text, /failed/i);
  assert.equal(battle.activeE.currentHp, 500);
});

test("enemy AI ranks dynamic and fixed moves by effective power", () => {
  const flailBattle = battlefield(
    mk({ name: "Player", hp: 300 }),
    mk({ name: "Enemy", hp: 100, moves: [TACKLE, FLAIL] })
  );
  flailBattle.activeE.currentHp = 1;
  assert.equal(flailBattle.enemyChooseMove().name, "Flail");

  const fixedBattle = battlefield(
    mk({ name: "Player", hp: 300 }),
    mk({ name: "Enemy", hp: 300, moves: [TACKLE, SEISMIC_TOSS] })
  );
  assert.equal(fixedBattle.enemyChooseMove().name, "Seismic Toss");

  const failBattle = battlefield(
    mk({ name: "Player", hp: 300 }),
    mk({ name: "Enemy", hp: 300, moves: [FLING, TACKLE] })
  );
  assert.equal(failBattle.enemyChooseMove().name, "Tackle");

  const ohkoBattle = battlefield(
    mk({ name: "Player", hp: 300 }),
    mk({ name: "Enemy", hp: 300, moves: [TACKLE, ...OHKO_MOVES] })
  );
  assert.equal(ohkoBattle.enemyChooseMove().name, "Fissure");
});
