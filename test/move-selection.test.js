// Unit tests for the pure moveset-selection helper used by the generator.
// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");

const { selectMoveset, toMoveRecord } = require("../scripts/move-selection.js");

const levelUp = (name, level, method = "level-up") => ({
  move: { name },
  version_group_details: [
    { level_learned_at: level, move_learn_method: { name: method } },
  ],
});

test("selects the 4 highest-level level-up moves at or below 100", () => {
  const moves = [
    levelUp("tackle", 1),
    levelUp("growl", 1),
    levelUp("thunder-shock", 7),
    levelUp("quick-attack", 10),
    levelUp("thunder-wave", 15),
    levelUp("thunder", 20),
    levelUp("hidden-power", 100),
    levelUp("future-move", 101),
    levelUp("toxic", 50, "machine"),
  ];

  assert.deepEqual(selectMoveset(moves), [
    { name: "quick-attack", level: 10 },
    { name: "thunder-wave", level: 15 },
    { name: "thunder", level: 20 },
    { name: "hidden-power", level: 100 },
  ]);
});

test("deduplicates moves across version groups keeping the highest level", () => {
  const moves = [
    {
      move: { name: "ember" },
      version_group_details: [
        { level_learned_at: 10, move_learn_method: { name: "level-up" } },
        { level_learned_at: 25, move_learn_method: { name: "level-up" } },
      ],
    },
    levelUp("scratch", 1),
  ];

  assert.deepEqual(selectMoveset(moves), [
    { name: "scratch", level: 1 },
    { name: "ember", level: 25 },
  ]);
});

test("returns fewer than 4 moves when fewer level-up moves exist", () => {
  const moves = [levelUp("growl", 1), levelUp("pound", 1)];

  assert.deepEqual(selectMoveset(moves), [
    { name: "growl", level: 1 },
    { name: "pound", level: 1 },
  ]);
});

test("returns an empty array when there are no level-up moves", () => {
  assert.deepEqual(selectMoveset([levelUp("toxic", 50, "machine")]), []);
  assert.deepEqual(selectMoveset([]), []);
});

test("shapes a move record with its English name, type, kind, power and priority", () => {
  const record = toMoveRecord({
    name: "u-turn",
    names: [
      { language: { name: "ja" }, name: "U-turn (ja)" },
      { language: { name: "en" }, name: "U-turn" },
    ],
    type: { name: "bug" },
    damage_class: { name: "physical" },
    power: 70,
    priority: 0,
  });

  assert.deepEqual(record, {
    name: "U-turn",
    type: "bug",
    kind: "physical",
    power: 70,
    priority: 0,
  });
});

test("status moves normalize power to 0 and variable damaging power stays null", () => {
  const status = toMoveRecord({
    name: "growl",
    names: [{ language: { name: "en" }, name: "Growl" }],
    type: { name: "normal" },
    damage_class: { name: "status" },
    power: null,
    priority: 0,
  });
  assert.equal(status.power, 0);

  const variable = toMoveRecord({
    name: "seismic-toss",
    names: [{ language: { name: "en" }, name: "Seismic Toss" }],
    type: { name: "fighting" },
    damage_class: { name: "physical" },
    power: null,
    priority: 0,
  });
  assert.equal(variable.power, null);

  const counter = toMoveRecord({
    name: "counter",
    names: [{ language: { name: "en" }, name: "Counter" }],
    type: { name: "fighting" },
    damage_class: { name: "physical" },
    power: null,
    priority: -5,
  });
  assert.equal(counter.priority, -5);
});
