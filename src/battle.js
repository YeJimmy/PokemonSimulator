// src/battle.js: the battle engine.
// Pure logic, no DOM: it takes teams in, and reports events out through
// callbacks. The UI (app.js) renders those events as sprites, HP bars
// and a log. This separation keeps the rules easy to test and tweak.

// Each Pokemon's moveset comes from its generated data (moves.generated.js),
// attached to the Pokemon object by src/data.js. The engine only reads
// `pokemon.moves`; there is no shared generic move list.

const BATTLE_LEVEL = 100;

// The 24 moves in the generated roster that PokeAPI gives `power: null`
// (fixed-damage, dynamic-power, retaliation, resource and OHKO moves).
// The battle engine dispatches these by name instead of the normal formula.
const SPECIAL_MOVE_NAMES = new Set([
  "Beat Up",
  "Counter",
  "Dragon Rage",
  "Endeavor",
  "Final Gambit",
  "Fissure",
  "Flail",
  "Fling",
  "Guillotine",
  "Gyro Ball",
  "Heat Crash",
  "Heavy Slam",
  "Horn Drill",
  "Metal Burst",
  "Mirror Coat",
  "Natural Gift",
  "Punishment",
  "Reversal",
  "Seismic Toss",
  "Sheer Cold",
  "Spit Up",
  "Super Fang",
  "Trump Card",
  "Wring Out",
]);

const FAILED_MOVE = () => ({ damage: 0, isCrit: false, failed: true });

// Gen V+ Flail / Reversal power table.
function flailPower(currentHp, maxHp) {
  if (48 * currentHp <= maxHp * 2) return 200;
  if (48 * currentHp <= maxHp * 5) return 150;
  if (48 * currentHp <= maxHp * 10) return 100;
  if (48 * currentHp <= maxHp * 17) return 80;
  if (48 * currentHp <= maxHp * 33) return 40;
  return 20;
}

function gyroBallPower(attackerSpeed, defenderSpeed) {
  const speed = Math.max(1, attackerSpeed);
  return Math.min(150, Math.floor((25 * defenderSpeed) / speed) + 1);
}

function weightMovePower(attackerWeight, defenderWeight) {
  const attacker = Number.isFinite(attackerWeight) ? attackerWeight : 1;
  const defender = Math.max(1, Number.isFinite(defenderWeight) ? defenderWeight : 1);
  const ratio = attacker / defender;
  if (ratio >= 5) return 120;
  if (ratio >= 4) return 100;
  if (ratio >= 3) return 80;
  if (ratio >= 2) return 60;
  if (ratio > 1) return 40;
  return 20;
}

function wringOutPower(currentHp, maxHp) {
  return Math.max(1, Math.floor((120 * currentHp) / Math.max(1, maxHp)));
}

function beatUpPower(attacker, partySize) {
  const baseAttack = Math.floor((attacker.pokemon.stats.attack - 99) / 2);
  return (Math.floor(baseAttack / 10) + 5) * partySize;
}

// A combatant is a Pokemon plus battle-specific state (current HP).
class Combatant {
  constructor(pokemon) {
    this.pokemon = pokemon;
    this.maxHp = pokemon.stats.hp;
    this.currentHp = pokemon.stats.hp;
    this.lastDamageTaken = null;
  }

  get fainted() {
    return this.currentHp <= 0;
  }
}

class Battle {
  // playerTeam / enemyTeam: arrays of Pokemon. They are cloned into
  // Combatants so battling never mutates the Pokédex copies.
  constructor(playerTeam, enemyTeam) {
    this.player = playerTeam.map((p) => new Combatant(p));
    this.enemy = enemyTeam.map((p) => new Combatant(p));
    this.activePlayer = 0;
    this.activeEnemy = 0;
    this.over = false;
    this.winner = null;
  }

  get activeP() {
    return this.player[this.activePlayer];
  }

  get activeE() {
    return this.enemy[this.activeEnemy];
  }

  // Simplified Pokémon damage formula at level 100, with a little
  // random variance and a 1/16 critical-hit chance. Status moves deal 0.
  calculateDamage(attacker, defender, move, context = {}) {
    if (move.kind === "status") return { damage: 0, isCrit: false };
    if (SPECIAL_MOVE_NAMES.has(move.name)) {
      return this.calculateSpecialDamage(attacker, defender, move, context);
    }

    const power = Number.isFinite(move.power) ? move.power : 0;
    return this.damageFromPower(attacker, defender, move, power);
  }

  damageFromPower(attacker, defender, move, power) {
    const a =
      move.kind === "physical"
        ? attacker.pokemon.stats.attack
        : attacker.pokemon.stats.specialAttack;
    const d =
      move.kind === "physical"
        ? defender.pokemon.stats.defense
        : defender.pokemon.stats.specialDefense;

    const base =
      Math.floor(
        Math.floor((2 * BATTLE_LEVEL) / 5 + 2) * power * (a / d) / 50
      ) + 2;

    const isCrit = Math.random() < 1 / 16;
    const variance = 0.85 + Math.random() * 0.15;
    const damage = Math.max(1, Math.floor(base * variance * (isCrit ? 1.5 : 1)));
    return { damage, isCrit };
  }

  // Power for the dynamic-power special moves, or null if `move` is not
  // one of them.
  specialMovePower(move, attacker, defender, context = {}) {
    switch (move.name) {
      case "Flail":
      case "Reversal":
        return flailPower(attacker.currentHp, attacker.maxHp);
      case "Gyro Ball":
        return gyroBallPower(
          attacker.pokemon.stats.speed,
          defender.pokemon.stats.speed
        );
      case "Heavy Slam":
      case "Heat Crash":
        return weightMovePower(attacker.pokemon.weight, defender.pokemon.weight);
      case "Wring Out":
        return wringOutPower(defender.currentHp, defender.maxHp);
      case "Punishment":
        return 60;
      case "Trump Card":
        return 40;
      case "Beat Up":
        return beatUpPower(attacker, Math.max(1, context.partySize ?? 1));
      default:
        return null;
    }
  }

  calculateSpecialDamage(attacker, defender, move, context = {}) {
    const lastHit = attacker.lastDamageTaken;

    switch (move.name) {
      case "Dragon Rage":
        return { damage: 40, isCrit: false };
      case "Seismic Toss":
        return { damage: BATTLE_LEVEL, isCrit: false };
      case "Super Fang":
        return { damage: Math.max(1, Math.floor(defender.currentHp / 2)), isCrit: false };
      case "Endeavor": {
        const damage = defender.currentHp - attacker.currentHp;
        return damage > 0 ? { damage, isCrit: false } : FAILED_MOVE();
      }
      case "Final Gambit":
        return { damage: attacker.currentHp, isCrit: false, selfFaint: true };
      case "Counter":
        if (!lastHit || lastHit.kind !== "physical") return FAILED_MOVE();
        return { damage: lastHit.amount * 2, isCrit: false };
      case "Mirror Coat":
        if (!lastHit || lastHit.kind !== "special") return FAILED_MOVE();
        return { damage: lastHit.amount * 2, isCrit: false };
      case "Metal Burst":
        if (!lastHit) return FAILED_MOVE();
        return { damage: Math.floor(lastHit.amount * 1.5), isCrit: false };
      case "Fling":
      case "Natural Gift":
      case "Spit Up":
        return FAILED_MOVE();
      case "Fissure":
      case "Guillotine":
      case "Horn Drill":
      case "Sheer Cold":
        if (Math.random() < 0.3) {
          return { damage: defender.currentHp, isCrit: false };
        }
        return { damage: 0, isCrit: false, missed: true };
      default: {
        const power = this.specialMovePower(move, attacker, defender, context);
        if (power === null) return FAILED_MOVE();
        return this.damageFromPower(attacker, defender, move, power);
      }
    }
  }

  // Rough power of a move in the current battle state, used by the enemy AI
  // so dynamic/fixed moves compete fairly with normal power values.
  effectivePower(move, attacker, defender, context = {}) {
    if (move.kind === "status") return 0;
    if (!SPECIAL_MOVE_NAMES.has(move.name)) {
      return Number.isFinite(move.power) ? move.power : 0;
    }

    const lastHit = attacker.lastDamageTaken;
    switch (move.name) {
      case "Dragon Rage":
        return 40;
      case "Seismic Toss":
        return BATTLE_LEVEL;
      case "Super Fang":
        return Math.max(1, Math.floor(defender.currentHp / 2));
      case "Endeavor":
        return Math.max(0, defender.currentHp - attacker.currentHp);
      case "Final Gambit":
        return attacker.currentHp;
      case "Counter":
        return lastHit && lastHit.kind === "physical" ? lastHit.amount * 2 : 0;
      case "Mirror Coat":
        return lastHit && lastHit.kind === "special" ? lastHit.amount * 2 : 0;
      case "Metal Burst":
        return lastHit ? Math.floor(lastHit.amount * 1.5) : 0;
      case "Fling":
      case "Natural Gift":
      case "Spit Up":
        return 0;
      case "Fissure":
      case "Guillotine":
      case "Horn Drill":
      case "Sheer Cold":
        return 0.3 * defender.currentHp;
      default: {
        const power = this.specialMovePower(move, attacker, defender, context);
        return power === null ? 0 : power;
      }
    }
  }

  // The enemy AI picks the move with the highest effective power in the
  // current battle state. Ties keep the move listed first.
  enemyChooseMove() {
    const moves = this.activeE.pokemon.moves || [];
    if (moves.length === 0) {
      throw new Error(`${this.activeE.pokemon.name} has no moves`);
    }
    const context = {
      partySize: this.enemy.filter((c) => !c.fainted).length || 1,
    };
    let best = moves[0];
    let bestPower = this.effectivePower(
      best,
      this.activeE,
      this.activeP,
      context
    );
    for (const move of moves) {
      const power = this.effectivePower(
        move,
        this.activeE,
        this.activeP,
        context
      );
      if (power > bestPower) {
        best = move;
        bestPower = power;
      }
    }
    return best;
  }

  // Run one full turn. `playerMove` is one of the active player's moves.
  // Returns a list of events so the UI can narrate what happened.
  takeTurn(playerMove) {
    if (this.over) return [];
    if (!(this.activeP.pokemon.moves || []).includes(playerMove)) {
      throw new Error(
        `${this.activeP.pokemon.name} cannot use ${playerMove?.name ?? "that move"}`
      );
    }

    const events = [];
    for (const combatant of [...this.player, ...this.enemy]) {
      combatant.lastDamageTaken = null;
    }
    const enemyMove = this.enemyChooseMove();

    // Turn order: priority first, then Speed, then a coin flip on ties.
    const order = this.decideOrder(playerMove, enemyMove);

    for (const actor of order) {
      if (this.over) break;

      const attacker = actor === "player" ? this.activeP : this.activeE;
      const defender = actor === "player" ? this.activeE : this.activeP;
      const move = actor === "player" ? playerMove : enemyMove;
      const attackerName = actor === "player" ? "Your" : "Enemy";

      if (attacker.fainted || defender.fainted) continue;

      if (move.kind === "status") {
        events.push({
          type: "status",
          actor,
          move: move.name,
          text: `${attackerName} ${attacker.pokemon.name} used ${move.name}!`,
        });
        continue;
      }

      const team = actor === "player" ? this.player : this.enemy;
      const context = {
        partySize: team.filter((c) => !c.fainted).length || 1,
      };
      const { damage, isCrit, failed, missed, selfFaint } =
        this.calculateDamage(attacker, defender, move, context);

      if (missed) {
        events.push({
          type: "attack",
          actor,
          move: move.name,
          damage: 0,
          isCrit: false,
          missed: true,
          targetHp: defender.currentHp,
          targetMaxHp: defender.maxHp,
          text: `${attackerName} ${attacker.pokemon.name} used ${move.name}! It missed!`,
        });
        continue;
      }

      if (failed) {
        events.push({
          type: "attack",
          actor,
          move: move.name,
          damage: 0,
          isCrit: false,
          failed: true,
          targetHp: defender.currentHp,
          targetMaxHp: defender.maxHp,
          text: `${attackerName} ${attacker.pokemon.name} used ${move.name}! But it failed!`,
        });
        continue;
      }

      defender.currentHp = Math.max(0, defender.currentHp - damage);
      if (damage > 0) {
        defender.lastDamageTaken = { amount: damage, kind: move.kind };
      }

      events.push({
        type: "attack",
        actor,
        move: move.name,
        damage,
        isCrit,
        targetHp: defender.currentHp,
        targetMaxHp: defender.maxHp,
        text: `${attackerName} ${attacker.pokemon.name} used ${move.name}!${
          isCrit ? " A critical hit!" : ""
        } (${damage} damage)`,
      });

      if (defender.fainted) {
        events.push({
          type: "faint",
          actor: actor === "player" ? "enemy" : "player",
          text: `${defender.pokemon.name} fainted!`,
        });
        this.handleFaint(actor === "player" ? "enemy" : "player", events);
      }

      if (selfFaint && !attacker.fainted) {
        attacker.currentHp = 0;
        events.push({
          type: "faint",
          actor,
          text: `${attacker.pokemon.name} fainted!`,
        });
        if (!this.over) this.handleFaint(actor, events);
      }
    }

    return events;
  }

  decideOrder(playerMove, enemyMove) {
    if (playerMove.priority !== enemyMove.priority) {
      return playerMove.priority > enemyMove.priority ? ["player", "enemy"] : ["enemy", "player"];
    }
    const pSpeed = this.activeP.pokemon.stats.speed;
    const eSpeed = this.activeE.pokemon.stats.speed;
    if (pSpeed === eSpeed) return Math.random() < 0.5 ? ["player", "enemy"] : ["enemy", "player"];
    return pSpeed > eSpeed ? ["player", "enemy"] : ["enemy", "player"];
  }

  // After a faint, send in the next Pokémon or end the battle.
  handleFaint(side, events) {
    const team = side === "player" ? this.player : this.enemy;
    const nextIndex = team.findIndex((c) => !c.fainted);

    if (nextIndex === -1) {
      this.over = true;
      this.winner = side === "player" ? "enemy" : "player";
      events.push({
        type: "battle-end",
        winner: this.winner,
        text:
          this.winner === "player"
            ? "You won the battle!"
            : "You lost the battle...",
      });
      return;
    }

    if (side === "player") this.activePlayer = nextIndex;
    else this.activeEnemy = nextIndex;

    events.push({
      type: "switch",
      side,
      pokemonIndex: nextIndex,
      text:
        side === "player"
          ? `Go, ${team[nextIndex].pokemon.name}!`
          : `Enemy sent out ${team[nextIndex].pokemon.name}!`,
    });
  }
}

// Build an enemy team of `size` Pokémon, chosen at random (with repeats
// allowed when the Pokédex is smaller than the team size).
function buildEnemyTeam(allPokemons, size) {
  const team = [];
  for (let i = 0; i < size; i++) {
    team.push(allPokemons[Math.floor(Math.random() * allPokemons.length)]);
  }
  return team;
}

// Export for Node (tests) while staying a plain script in the browser,
// where `module` is undefined.
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    BATTLE_LEVEL,
    Combatant,
    Battle,
    buildEnemyTeam,
    SPECIAL_MOVE_NAMES,
  };
}
