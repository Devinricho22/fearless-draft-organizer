/*
 * LoL Fearless Draft Organizer — pure draft logic.
 * No DOM access here so the same file runs in the browser (window.DraftLogic)
 * and under Node for tests (module.exports).
 *
 * Fearless rule implemented: a champion PICKED in an earlier game of the
 * series is locked for the rest of the series — it can neither be picked
 * nor banned again. Bans do not carry over between games.
 */
(function (global) {
  "use strict";

  var ROLES = ["top", "jungle", "mid", "adc", "support"];
  var ROLE_LABELS = {
    top: "Top", jungle: "Jungle", mid: "Mid", adc: "ADC", support: "Support"
  };

  // Standard competitive draft order (20 actions):
  //   Ban phase 1 : B R B R B R
  //   Pick phase 1: B | R R | B B | R
  //   Ban phase 2 : R B R B
  //   Pick phase 2: R | B B | R
  var DRAFT_ORDER = [
    { type: "ban",  side: "blue" }, { type: "ban",  side: "red" },
    { type: "ban",  side: "blue" }, { type: "ban",  side: "red" },
    { type: "ban",  side: "blue" }, { type: "ban",  side: "red" },
    { type: "pick", side: "blue" },
    { type: "pick", side: "red" },  { type: "pick", side: "red" },
    { type: "pick", side: "blue" }, { type: "pick", side: "blue" },
    { type: "pick", side: "red" },
    { type: "ban",  side: "red" },  { type: "ban",  side: "blue" },
    { type: "ban",  side: "red" },  { type: "ban",  side: "blue" },
    { type: "pick", side: "red" },
    { type: "pick", side: "blue" }, { type: "pick", side: "blue" },
    { type: "pick", side: "red" }
  ];

  function createGame() {
    return {
      steps: DRAFT_ORDER.map(function () { return null; }), // championId | null
      pickRoles: {},   // stepIndex -> role, for pick steps only
      winner: null,    // "blue" | "red" | null
      notes: ""
    };
  }

  function createSeries() {
    return {
      teamBlue: "Blue Team",
      teamRed: "Red Team",
      format: 3,                       // 3 (Bo3) or 5 (Bo5)
      activeGame: 0,
      games: [createGame(), createGame(), createGame(), createGame(), createGame()]
    };
  }

  function isPickStep(stepIndex) { return DRAFT_ORDER[stepIndex].type === "pick"; }

  /** Champion ids picked by one side in one game, in draft order. */
  function picksOf(game, side) {
    var out = [];
    DRAFT_ORDER.forEach(function (step, i) {
      if (step.type === "pick" && (!side || step.side === side) && game.steps[i]) {
        out.push(game.steps[i]);
      }
    });
    return out;
  }

  /** Champion ids banned by one side in one game, in draft order. */
  function bansOf(game, side) {
    var out = [];
    DRAFT_ORDER.forEach(function (step, i) {
      if (step.type === "ban" && step.side === side && game.steps[i]) {
        out.push(game.steps[i]);
      }
    });
    return out;
  }

  /**
   * Fearless locks entering `gameIndex`: Map championId -> 1-based game
   * number where it was picked. Only earlier games lock.
   */
  function fearlessLocks(series, gameIndex) {
    var locks = new Map();
    for (var g = 0; g < gameIndex; g++) {
      picksOf(series.games[g]).forEach(function (id) {
        if (!locks.has(id)) locks.set(id, g + 1);
      });
    }
    return locks;
  }

  /** 1-based game number > gameIndex where champId is picked, or 0. */
  function pickedInLaterGame(series, gameIndex, champId) {
    for (var g = gameIndex + 1; g < series.format; g++) {
      if (picksOf(series.games[g]).indexOf(champId) !== -1) return g + 1;
    }
    return 0;
  }

  /** Step index where champId is used in this game (ban or pick), or -1. */
  function usedInGame(game, champId) {
    return game.steps.indexOf(champId);
  }

  /**
   * Validate assigning champId to a step. Returns { ok: true } or
   * { ok: false, code, game } where code is one of
   * "occupied" | "used-in-game" | "fearless-locked" | "picked-later".
   */
  function validateAssign(series, gameIndex, stepIndex, champId) {
    var game = series.games[gameIndex];
    if (game.steps[stepIndex]) return { ok: false, code: "occupied" };
    if (usedInGame(game, champId) !== -1) return { ok: false, code: "used-in-game" };
    var locks = fearlessLocks(series, gameIndex);
    if (locks.has(champId)) {
      return { ok: false, code: "fearless-locked", game: locks.get(champId) };
    }
    var later = pickedInLaterGame(series, gameIndex, champId);
    if (later) return { ok: false, code: "picked-later", game: later };
    return { ok: true };
  }

  /** Roles already taken by a side's picks in this game. */
  function takenRoles(game, side) {
    var taken = {};
    DRAFT_ORDER.forEach(function (step, i) {
      if (step.type === "pick" && step.side === side && game.steps[i] && game.pickRoles[i]) {
        taken[game.pickRoles[i]] = i;
      }
    });
    return taken;
  }

  /** Best free role for a champion on a side: its first free lane, else first free lane. */
  function autoRole(game, side, champion) {
    var taken = takenRoles(game, side);
    var lanes = (champion && champion.roles) || [];
    for (var i = 0; i < lanes.length; i++) {
      if (!taken.hasOwnProperty(lanes[i])) return lanes[i];
    }
    for (var j = 0; j < ROLES.length; j++) {
      if (!taken.hasOwnProperty(ROLES[j])) return ROLES[j];
    }
    return null;
  }

  /**
   * Assign a champion to a step (assumes validateAssign passed).
   * Pick steps get an auto role. Returns the assigned role or null.
   */
  function assignChampion(series, gameIndex, stepIndex, champId, championsById) {
    var game = series.games[gameIndex];
    game.steps[stepIndex] = champId;
    if (isPickStep(stepIndex)) {
      var role = autoRole(game, DRAFT_ORDER[stepIndex].side, championsById[champId]);
      if (role) game.pickRoles[stepIndex] = role;
      return role;
    }
    return null;
  }

  /** Change a pick's role, swapping with the teammate who held it. */
  function setPickRole(game, stepIndex, role) {
    if (!isPickStep(stepIndex) || ROLES.indexOf(role) === -1) return false;
    var side = DRAFT_ORDER[stepIndex].side;
    var taken = takenRoles(game, side);
    var previous = game.pickRoles[stepIndex] || null;
    if (taken.hasOwnProperty(role) && taken[role] !== stepIndex) {
      if (previous) game.pickRoles[taken[role]] = previous;
      else delete game.pickRoles[taken[role]];
    }
    game.pickRoles[stepIndex] = role;
    return true;
  }

  function clearStep(game, stepIndex) {
    game.steps[stepIndex] = null;
    delete game.pickRoles[stepIndex];
  }

  /** First empty step index, or -1 when the draft is complete. */
  function currentStepIndex(game) {
    return game.steps.indexOf(null);
  }

  /** Last filled step index, or -1. */
  function lastFilledStepIndex(game) {
    for (var i = game.steps.length - 1; i >= 0; i--) {
      if (game.steps[i]) return i;
    }
    return -1;
  }

  function seriesScore(series) {
    var score = { blue: 0, red: 0 };
    for (var g = 0; g < series.format; g++) {
      var w = series.games[g].winner;
      if (w === "blue" || w === "red") score[w]++;
    }
    return score;
  }

  function champName(championsById, id) {
    var c = championsById[id];
    return c ? c.name : id;
  }

  /** Picks of one side ordered by role (Top..Support), unassigned last. */
  function picksByRole(game, side, championsById) {
    var entries = [];
    DRAFT_ORDER.forEach(function (step, i) {
      if (step.type === "pick" && step.side === side && game.steps[i]) {
        entries.push({
          role: game.pickRoles[i] || null,
          name: champName(championsById, game.steps[i])
        });
      }
    });
    entries.sort(function (a, b) {
      var ai = a.role ? ROLES.indexOf(a.role) : ROLES.length;
      var bi = b.role ? ROLES.indexOf(b.role) : ROLES.length;
      return ai - bi;
    });
    return entries;
  }

  /** Plain-text series summary for clipboard / .txt export. */
  function exportSummary(series, championsById) {
    var score = seriesScore(series);
    var lines = [];
    lines.push("Fearless Draft Series — " + series.teamBlue + " vs " + series.teamRed +
               " (Bo" + series.format + ")");
    lines.push("Score: " + series.teamBlue + " " + score.blue + " – " +
               score.red + " " + series.teamRed);
    for (var g = 0; g < series.format; g++) {
      var game = series.games[g];
      var locks = fearlessLocks(series, g);
      lines.push("");
      var head = "Game " + (g + 1);
      if (game.winner) {
        head += " — Winner: " + (game.winner === "blue" ? series.teamBlue : series.teamRed);
      }
      lines.push(head);
      if (locks.size) {
        var lockedNames = Array.from(locks.keys()).map(function (id) {
          return champName(championsById, id);
        });
        lines.push("Fearless locked: " + lockedNames.join(", "));
      }
      [["blue", series.teamBlue], ["red", series.teamRed]].forEach(function (pair) {
        var side = pair[0], team = pair[1];
        var bans = bansOf(game, side).map(function (id) {
          return champName(championsById, id);
        });
        var picks = picksByRole(game, side, championsById).map(function (e) {
          return (e.role ? ROLE_LABELS[e.role] + " " : "") + e.name;
        });
        lines.push(team + " bans: " + (bans.length ? bans.join(", ") : "—"));
        lines.push(team + " picks: " + (picks.length ? picks.join(", ") : "—"));
      });
      if (game.notes && game.notes.trim()) {
        lines.push("Notes: " + game.notes.trim());
      }
    }
    return lines.join("\n") + "\n";
  }

  var api = {
    ROLES: ROLES,
    ROLE_LABELS: ROLE_LABELS,
    DRAFT_ORDER: DRAFT_ORDER,
    createGame: createGame,
    createSeries: createSeries,
    isPickStep: isPickStep,
    picksOf: picksOf,
    bansOf: bansOf,
    fearlessLocks: fearlessLocks,
    pickedInLaterGame: pickedInLaterGame,
    usedInGame: usedInGame,
    validateAssign: validateAssign,
    takenRoles: takenRoles,
    autoRole: autoRole,
    assignChampion: assignChampion,
    setPickRole: setPickRole,
    clearStep: clearStep,
    currentStepIndex: currentStepIndex,
    lastFilledStepIndex: lastFilledStepIndex,
    seriesScore: seriesScore,
    picksByRole: picksByRole,
    exportSummary: exportSummary
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.DraftLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
