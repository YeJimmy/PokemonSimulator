// Moveset tests for US-11 / task 11.1.
// src/moves.generated.js (built by scripts/generate-pokemon-data.js) must
// cover the whole Gen 1-3 roster, and data.js must attach each Pokemon's
// own moveset to its Pokemon object.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { parsePokemonData } = require("../src/data.js");

const DATA_FILE = path.join(__dirname, "..", "PokemonData.txt");
const parse = () => parsePokemonData(fs.readFileSync(DATA_FILE, "utf8"));

const MOVE_TYPES = new Set([
  "normal", "fighting", "flying", "poison", "ground", "rock", "bug",
  "ghost", "steel", "fire", "water", "grass", "electric", "psychic",
  "ice", "dragon", "dark", "fairy",
]);
const MOVE_KINDS = new Set(["physical", "special", "status"]);

test("every Pokemon has its own moveset of 1 to 4 valid moves", () => {
  const pokemons = parse();
  assert.equal(pokemons.length, 386);

  for (const pokemon of pokemons) {
    assert.ok(Array.isArray(pokemon.moves), `${pokemon.name} has moves`);
    assert.ok(
      pokemon.moves.length >= 1 && pokemon.moves.length <= 4,
      `${pokemon.name} has ${pokemon.moves.length} moves`
    );
    for (const move of pokemon.moves) {
      assert.equal(typeof move.name, "string", `${pokemon.name} move name`);
      assert.ok(move.name.length > 0, `${pokemon.name} empty move name`);
      assert.ok(
        MOVE_TYPES.has(move.type),
        `${pokemon.name} ${move.name} type ${move.type}`
      );
      assert.ok(
        MOVE_KINDS.has(move.kind),
        `${pokemon.name} ${move.name} kind ${move.kind}`
      );
      if (move.kind === "status") {
        assert.equal(move.power, 0, `${pokemon.name} status ${move.name} power`);
      } else {
        assert.ok(
          move.power === null || (typeof move.power === "number" && move.power >= 0),
          `${pokemon.name} ${move.name} power ${move.power}`
        );
      }
      assert.ok(
        Number.isInteger(move.priority),
        `${pokemon.name} ${move.name} priority ${move.priority}`
      );
    }
  }
});

test("roster movesets include status moves and many move types", () => {
  const moves = parse().flatMap((pokemon) => pokemon.moves);

  assert.ok(moves.some((move) => move.kind === "status"), "no status moves found");
  assert.ok(moves.some((move) => move.kind === "physical"), "no physical moves found");
  assert.ok(moves.some((move) => move.kind === "special"), "no special moves found");
  assert.ok(
    new Set(moves.map((move) => move.type)).size >= 10,
    "expected move types across the roster"
  );
});

test("different species have different movesets, not the old generic moves", () => {
  const byName = new Map(parse().map((pokemon) => [pokemon.name, pokemon]));
  const namesOf = (name) => byName.get(name).moves.map((move) => move.name);

  const pikachu = namesOf("Pikachu");
  const charizard = namesOf("Charizard");
  assert.notDeepEqual(pikachu, charizard);

  const generic = ["Tackle", "Special Blast", "Quick Strike"];
  assert.ok(
    pikachu.some((name) => !generic.includes(name)),
    "Pikachu still has only the old generic moves"
  );
  assert.ok(
    charizard.some((name) => !generic.includes(name)),
    "Charizard still has only the old generic moves"
  );
});

test("generated moveset map covers every roster name", () => {
  const { MOVESETS } = require("../src/moves.generated.js");
  for (const pokemon of parse()) {
    assert.ok(
      Array.isArray(MOVESETS[pokemon.name]) && MOVESETS[pokemon.name].length >= 1,
      `${pokemon.name} missing from generated movesets`
    );
  }
});

test("every null-power roster move has a battle engine handler", () => {
  const { SPECIAL_MOVE_NAMES } = require("../src/battle.js");
  const nullPowerNames = new Set(
    parse()
      .flatMap((pokemon) => pokemon.moves)
      .filter((move) => move.power === null)
      .map((move) => move.name)
  );

  assert.deepEqual(
    [...nullPowerNames].sort(),
    [...SPECIAL_MOVE_NAMES].sort()
  );
});
