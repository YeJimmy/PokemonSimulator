// Weight data tests for the generator's src/weights.generated.js output,
// used by weight-ratio moves (Heavy Slam, Heat Crash).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { parsePokemonData } = require("../src/data.js");

const DATA_FILE = path.join(__dirname, "..", "PokemonData.txt");
const parse = () => parsePokemonData(fs.readFileSync(DATA_FILE, "utf8"));

test("every roster Pokemon has a positive weight in generated data", () => {
  const { WEIGHTS } = require("../src/weights.generated.js");
  const pokemons = parse();

  for (const pokemon of pokemons) {
    assert.equal(
      WEIGHTS[pokemon.name],
      pokemon.weight,
      `${pokemon.name} weight not attached`
    );
    assert.ok(pokemon.weight > 0, `${pokemon.name} weight ${pokemon.weight}`);
  }
  assert.equal(WEIGHTS.Bulbasaur, 69);
  assert.equal(WEIGHTS.Wailord, 3980);
});
