// Pure moveset-selection and move-shaping helpers for the generator.
// A Pokemon's moveset is the 4 most recently learned level-up moves
// (level <= 100), including status moves and all elemental types.
const MAX_LEVEL = 100;
const MAX_MOVES = 4;

const compareStrings = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function selectMoveset(moveEntries) {
  const bestByMove = new Map();
  for (const entry of moveEntries || []) {
    for (const detail of entry.version_group_details || []) {
      if (detail.move_learn_method?.name !== "level-up") continue;
      const level = detail.level_learned_at;
      if (!Number.isInteger(level) || level < 0 || level > MAX_LEVEL) continue;
      const name = entry.move?.name;
      if (!name) continue;
      const previous = bestByMove.get(name);
      if (!previous || level > previous.level) {
        bestByMove.set(name, { name, level });
      }
    }
  }
  return [...bestByMove.values()]
    .sort((a, b) => a.level - b.level || compareStrings(a.name, b.name))
    .slice(-MAX_MOVES);
}

// "thunder-shock" -> "Thunder Shock"
function prettyMoveName(apiName) {
  return String(apiName)
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function toMoveRecord(detail) {
  const kind = detail.damage_class?.name ?? "status";
  const englishName = detail.names?.find((n) => n.language?.name === "en")?.name;
  return {
    name: englishName || prettyMoveName(detail.name),
    type: detail.type?.name ?? "normal",
    kind,
    // PokeAPI uses null power for variable/fixed-damage moves; keep null
    // for damaging moves, and normalize status moves to 0.
    power: kind === "status" ? 0 : Number.isFinite(detail.power) ? detail.power : null,
    priority: Number(detail.priority) || 0,
  };
}

module.exports = { selectMoveset, prettyMoveName, toMoveRecord };
