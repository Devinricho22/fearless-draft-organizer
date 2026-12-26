/*
 * LoL Fearless Draft Organizer — UI layer.
 * State lives in localStorage; all rules come from js/draft-logic.js.
 */
(function () {
  "use strict";

  var L = window.DraftLogic;
  var DATA = window.CHAMPION_DATA;
  var CHAMPIONS = DATA.champions;
  var BY_ID = {};
  CHAMPIONS.forEach(function (c) { BY_ID[c.id] = c; });

  var STORAGE_KEY = "fearless-draft-organizer:v1";

  var state = loadState();
  var poolFilter = { query: "", role: "all" };

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return L.createSeries();
      var parsed = JSON.parse(raw);
      // Minimal shape check; fall back to a fresh series if corrupted.
      if (!parsed || !Array.isArray(parsed.games) || parsed.games.length !== 5 ||
          (parsed.format !== 3 && parsed.format !== 5)) {
        return L.createSeries();
      }
      parsed.games.forEach(function (g) {
        if (!Array.isArray(g.steps) || g.steps.length !== 20) g.steps = L.createGame().steps;
        if (!g.pickRoles || typeof g.pickRoles !== "object") g.pickRoles = {};
        if (typeof g.notes !== "string") g.notes = "";
        if (g.winner !== "blue" && g.winner !== "red") g.winner = null;
      });
      if (typeof parsed.teamBlue !== "string") parsed.teamBlue = "Blue Team";
      if (typeof parsed.teamRed !== "string") parsed.teamRed = "Red Team";
      if (!(parsed.activeGame >= 0 && parsed.activeGame < parsed.format)) parsed.activeGame = 0;
      return parsed;
    } catch (e) {
      return L.createSeries();
    }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function game() { return state.games[state.activeGame]; }
  function teamName(side) { return side === "blue" ? state.teamBlue : state.teamRed; }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  /* ---------------- toast ---------------- */
  var toastTimer = null;
  function toast(message) {
    var el = document.getElementById("toast");
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
  }

  /* ---------------- champion icon with initial fallback ---------------- */
  function iconHtml(champ) {
    return '<img class="champ-icon" src="' + champ.icon + '" alt="" loading="lazy" ' +
      'onerror="this.outerHTML=\'<span class=&quot;icon-fallback&quot;>' +
      esc(champ.name.charAt(0)) + '</span>\'">';
  }

  /* ---------------- rendering ---------------- */
  function renderScoreboard() {
    var score = L.seriesScore(state);
    document.getElementById("scoreboard").innerHTML =
      '<span class="sb-blue">' + esc(state.teamBlue) + "</span>" +
      '<span class="sb-score">' + score.blue + " – " + score.red + "</span>" +
      '<span class="sb-red">' + esc(state.teamRed) + "</span>" +
      '<span class="sb-format">Bo' + state.format + " · Fearless</span>";
  }

  function renderTabs() {
    var html = "";
    for (var g = 0; g < state.format; g++) {
      var w = state.games[g].winner;
      var sub = w
        ? '<small class="tab-winner-' + w + '">' + esc(teamName(w)) + " won</small>"
        : "<small>" + draftProgress(state.games[g]) + "</small>";
      html += '<button type="button" class="game-tab' + (g === state.activeGame ? " active" : "") +
        '" data-game="' + g + '">Game ' + (g + 1) + sub + "</button>";
    }
    document.getElementById("gameTabs").innerHTML = html;
  }

  function draftProgress(g) {
    var filled = g.steps.filter(Boolean).length;
    if (filled === 0) return "Not started";
    if (filled === 20) return "Draft complete";
    return filled + " / 20 actions";
  }

  function stepLabel(stepIndex) {
    var step = L.DRAFT_ORDER[stepIndex];
    // Number within side+type, e.g. "Ban 3", "Pick 2"
    var n = 0;
    for (var i = 0; i <= stepIndex; i++) {
      if (L.DRAFT_ORDER[i].side === step.side && L.DRAFT_ORDER[i].type === step.type) n++;
    }
    return (step.type === "ban" ? "Ban " : "Pick ") + n;
  }

  function renderBoard() {
    var g = game();
    var current = L.currentStepIndex(g);

    var cs = document.getElementById("currentStep");
    if (current === -1) {
      cs.innerHTML = '<span class="cs-done">Game ' + (state.activeGame + 1) +
        " draft complete</span>";
    } else {
      var step = L.DRAFT_ORDER[current];
      cs.innerHTML = "Game " + (state.activeGame + 1) + " · " +
        '<span class="cs-' + step.side + '">' + esc(teamName(step.side)) + "</span> " +
        stepLabel(current).toLowerCase() + " — tap a champion in the pool";
    }
    document.getElementById("undoStep").disabled = L.lastFilledStepIndex(g) === -1;

    var locks = L.fearlessLocks(state, state.activeGame);
    var banner = document.getElementById("lockBanner");
    if (locks.size) {
      var names = Array.from(locks.entries()).map(function (entry) {
        return BY_ID[entry[0]] ? BY_ID[entry[0]].name : entry[0];
      });
      banner.hidden = false;
      banner.textContent = "🔒 Fearless-locked this game (" + locks.size + "): " + names.join(", ");
    } else {
      banner.hidden = true;
    }

    ["blue", "red"].forEach(function (side) {
      document.getElementById(side === "blue" ? "sideBlue" : "sideRed").innerHTML =
        sideHtml(side, current);
    });

    renderWinnerRow();
    document.getElementById("notesGameLabel").textContent = "Game " + (state.activeGame + 1);
    var notes = document.getElementById("gameNotes");
    if (notes.value !== g.notes) notes.value = g.notes;
  }

  function sideHtml(side, current) {
    var g = game();
    var banSlots = "", pickSlots = "";
    L.DRAFT_ORDER.forEach(function (step, i) {
      if (step.side !== side) return;
      var champId = g.steps[i];
      var champ = champId ? BY_ID[champId] : null;
      var cls = "slot " + step.type + (champ ? " filled" : " empty") +
        (i === current ? " current" : "");
      if (step.type === "ban") {
        banSlots += '<div class="' + cls + '" title="' + esc(teamName(side)) + " " +
          stepLabel(i) + (champ ? ": " + champ.name : "") + '">' +
          '<span class="slot-num">' + stepLabel(i).replace("Ban ", "B") + "</span>" +
          (champ ? iconHtml(champ) + '<span class="ban-slash">✕</span>' +
            clearBtn(i) : "") +
          "</div>";
      } else {
        pickSlots += '<div class="' + cls + '">' +
          (champ ? iconHtml(champ) +
            '<div class="pick-meta"><div class="pick-name">' + esc(champ.name) + "</div>" +
            '<div class="pick-role">' + esc(L.ROLE_LABELS[g.pickRoles[i]] || "No role") +
            " · " + stepLabel(i) + "</div></div>" +
            roleSelect(i, g.pickRoles[i]) + clearBtn(i)
          : '<div class="pick-meta"><span class="slot-placeholder">' + stepLabel(i) +
            (i === current ? " — waiting…" : "") + "</span></div>") +
          "</div>";
      }
    });
    return "<h3>" + esc(teamName(side)) + "</h3>" +
      "<h4>Bans</h4><div class=\"ban-row\">" + banSlots + "</div>" +
      "<h4>Picks</h4>" + pickSlots;
  }

  function clearBtn(stepIndex) {
    return '<button type="button" class="clear-step" data-clear="' + stepIndex +
      '" title="Clear this slot" aria-label="Clear this slot">×</button>';
  }

  function roleSelect(stepIndex, currentRole) {
    var opts = L.ROLES.map(function (role) {
      return '<option value="' + role + '"' + (role === currentRole ? " selected" : "") +
        ">" + L.ROLE_LABELS[role] + "</option>";
    }).join("");
    return '<select class="role-select" data-role-for="' + stepIndex +
      '" aria-label="Assign role">' + opts + "</select>";
  }

  function renderWinnerRow() {
    var w = game().winner;
    document.getElementById("winnerRow").innerHTML =
      '<span class="winner-label">Game ' + (state.activeGame + 1) + " winner:</span>" +
      '<button type="button" class="btn winner-btn' + (w === "blue" ? " won-blue" : "") +
        '" data-winner="blue">' + esc(state.teamBlue) + "</button>" +
      '<button type="button" class="btn winner-btn' + (w === "red" ? " won-red" : "") +
        '" data-winner="red">' + esc(state.teamRed) + "</button>";
  }

  function championState(champ) {
    var g = game();
    var usedAt = L.usedInGame(g, champ.id);
    if (usedAt !== -1) {
      return { cls: "state-used", badge: L.DRAFT_ORDER[usedAt].type === "ban" ? "BANNED" : "PICKED" };
    }
    var locks = L.fearlessLocks(state, state.activeGame);
    if (locks.has(champ.id)) {
      return { cls: "state-locked", badge: "🔒 G" + locks.get(champ.id) };
    }
    var later = L.pickedInLaterGame(state, state.activeGame, champ.id);
    if (later) return { cls: "state-later", badge: "G" + later + " PICK" };
    return { cls: "", badge: "" };
  }

  function renderPool() {
    var q = poolFilter.query.trim().toLowerCase();
    var list = CHAMPIONS.filter(function (c) {
      if (poolFilter.role !== "all" && c.roles.indexOf(poolFilter.role) === -1) return false;
      if (q && c.name.toLowerCase().indexOf(q) === -1 &&
          c.id.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var grid = document.getElementById("poolGrid");
    if (!list.length) {
      grid.innerHTML = '<p class="pool-empty">No champions match that filter.</p>';
    } else {
      grid.innerHTML = list.map(function (c) {
        var st = championState(c);
        return '<button type="button" class="tile ' + st.cls + '" data-champ="' + c.id +
          '" title="' + esc(c.name) + " — " + esc(c.title) + " (" +
          c.roles.map(function (r) { return L.ROLE_LABELS[r]; }).join(" / ") + ')">' +
          (st.badge ? '<span class="tile-badge">' + st.badge + "</span>" : "") +
          iconHtml(c) +
          '<span class="tile-name">' + esc(c.name) + "</span></button>";
      }).join("");
    }
    var current = L.currentStepIndex(game());
    document.getElementById("poolHint").textContent = current === -1
      ? "Draft complete — clear a slot on the board to change it, or switch games above."
      : "Showing " + list.length + " of " + CHAMPIONS.length +
        " champions. Tap one to assign it to the highlighted slot.";
  }

  function renderSummary() {
    document.getElementById("summaryPreview").textContent =
      L.exportSummary(state, BY_ID);
  }

  function renderAll() {
    renderScoreboard();
    renderTabs();
    renderBoard();
    renderPool();
    renderSummary();
  }

  /* ---------------- actions ---------------- */
  function assignFromPool(champId) {
    var champ = BY_ID[champId];
    var current = L.currentStepIndex(game());
    if (current === -1) {
      toast("Game " + (state.activeGame + 1) + " draft is complete. Clear a slot to change it.");
      return;
    }
    var verdict = L.validateAssign(state, state.activeGame, current, champId);
    if (!verdict.ok) {
      if (verdict.code === "fearless-locked") {
        toast("🔒 " + champ.name + " is Fearless-locked — picked in Game " + verdict.game +
          ", so it can't be picked or banned again this series.");
      } else if (verdict.code === "used-in-game") {
        toast(champ.name + " is already banned or picked in this game.");
      } else if (verdict.code === "picked-later") {
        toast(champ.name + " is already picked in Game " + verdict.game +
          ". Clear it there first if you want it here.");
      } else {
        toast("That slot is already filled.");
      }
      return;
    }
    L.assignChampion(state, state.activeGame, current, champId, BY_ID);
    save();
    renderAll();
  }

  /* ---------------- wiring ---------------- */
  function init() {
    document.getElementById("dataVersion").textContent = "v" + DATA.version;

    var blueInput = document.getElementById("teamBlue");
    var redInput = document.getElementById("teamRed");
    var formatSelect = document.getElementById("format");
    blueInput.value = state.teamBlue;
    redInput.value = state.teamRed;
    formatSelect.value = String(state.format);

    blueInput.addEventListener("input", function () {
      state.teamBlue = blueInput.value.trim() || "Blue Team";
      save(); renderScoreboard(); renderTabs(); renderBoard(); renderSummary();
    });
    redInput.addEventListener("input", function () {
      state.teamRed = redInput.value.trim() || "Red Team";
      save(); renderScoreboard(); renderTabs(); renderBoard(); renderSummary();
    });
    formatSelect.addEventListener("change", function () {
      state.format = parseInt(formatSelect.value, 10);
      if (state.activeGame >= state.format) state.activeGame = state.format - 1;
      save(); renderAll();
      toast("Series format set to Best of " + state.format + ".");
    });
    document.getElementById("resetSeries").addEventListener("click", function () {
      if (!window.confirm("Reset the whole series? All games, notes and winners will be cleared.")) return;
      var keepBlue = state.teamBlue, keepRed = state.teamRed, keepFormat = state.format;
      state = L.createSeries();
      state.teamBlue = keepBlue; state.teamRed = keepRed; state.format = keepFormat;
      save(); renderAll();
      toast("Series reset. Fresh draft, no locks.");
    });

    document.getElementById("gameTabs").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-game]");
      if (!btn) return;
      state.activeGame = parseInt(btn.getAttribute("data-game"), 10);
      save(); renderAll();
    });

    document.querySelector(".board").addEventListener("click", function (e) {
      var clear = e.target.closest("[data-clear]");
      if (clear) {
        L.clearStep(game(), parseInt(clear.getAttribute("data-clear"), 10));
        save(); renderAll();
        return;
      }
      var winnerBtn = e.target.closest("[data-winner]");
      if (winnerBtn) {
        var side = winnerBtn.getAttribute("data-winner");
        game().winner = game().winner === side ? null : side;
        save(); renderAll();
      }
    });
    document.querySelector(".board").addEventListener("change", function (e) {
      var select = e.target.closest("[data-role-for]");
      if (!select) return;
      L.setPickRole(game(), parseInt(select.getAttribute("data-role-for"), 10), select.value);
      save(); renderAll();
    });
    document.getElementById("undoStep").addEventListener("click", function () {
      var last = L.lastFilledStepIndex(game());
      if (last === -1) return;
      L.clearStep(game(), last);
      save(); renderAll();
    });
    document.getElementById("gameNotes").addEventListener("input", function (e) {
      game().notes = e.target.value;
      save(); renderSummary();
    });

    var chips = ["all"].concat(L.ROLES).map(function (role) {
      return '<button type="button" class="chip' + (role === "all" ? " active" : "") +
        '" data-role-filter="' + role + '">' +
        (role === "all" ? "All" : L.ROLE_LABELS[role]) + "</button>";
    }).join("");
    document.getElementById("roleChips").innerHTML = chips;
    document.getElementById("roleChips").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-role-filter]");
      if (!chip) return;
      poolFilter.role = chip.getAttribute("data-role-filter");
      document.querySelectorAll("[data-role-filter]").forEach(function (el) {
        el.classList.toggle("active", el === chip);
      });
      renderPool();
    });
    document.getElementById("search").addEventListener("input", function (e) {
      poolFilter.query = e.target.value;
      renderPool();
    });
    document.getElementById("poolGrid").addEventListener("click", function (e) {
      var tile = e.target.closest("[data-champ]");
      if (tile) assignFromPool(tile.getAttribute("data-champ"));
    });

    document.getElementById("copySummary").addEventListener("click", function () {
      var text = L.exportSummary(state, BY_ID);
      function done() { toast("Series summary copied to clipboard."); }
      function fallback() {
        var ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); done(); }
        catch (err) { toast("Copy failed — use Download .txt instead."); }
        document.body.removeChild(ta);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else {
        fallback();
      }
    });
    document.getElementById("downloadSummary").addEventListener("click", function () {
      var text = L.exportSummary(state, BY_ID);
      var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "fearless-draft-" +
        state.teamBlue.replace(/\W+/g, "-").toLowerCase() + "-vs-" +
        state.teamRed.replace(/\W+/g, "-").toLowerCase() + ".txt";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast("Summary downloaded as .txt");
    });

    renderAll();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
