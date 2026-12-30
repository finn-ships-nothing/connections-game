(function () {
  "use strict";

  // ----- SETTINGS -----
  var TITLE = "Liaisons";
  var PUZZLE_FILE = "puzzles.txt";
  var MAX_MISTAKES = 4;
  var SHOW_PAST_PUZZLES = true;
  // --------------------

  var app = document.getElementById("jeux");
  var errors = [];
  var params = new URLSearchParams(window.location.search);

  // Preview: add ?cluster_date=2027-01-04 to the address to see a puzzle as if it were that day.
  // Add ?preview=true to see any problems in puzzles.txt.
  var previewParam = params.get("cluster_date");
  var previewDate = /^\d{4}-\d{2}-\d{2}$/.test(previewParam || "") ? previewParam : null;
  var showErrors = previewDate !== null || params.get("preview") === "true" || window.location.protocol === "file:";
  var today = previewDate || localDate(new Date());

  var live = [];
  var puzzle, state, selected = [], message = "";

  fetch(PUZZLE_FILE, { cache: "no-cache" })
    .then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.text();
    })
    .then(start)
    .catch(function (error) {
      console.error(error);
      app.textContent = window.location.protocol === "file:"
        ? "Votre navigateur ne charge pas correctement les puzzles. Mettez-les plutôt sur un serveur local (voir README.md)."
        : "Désolé, le chargement du puzzle a échoué. SVP revenez plus tard.";
    });

  function start(text) {
    live = readPuzzles(text).filter(function (p) { return p.date <= today; });
    if (live.length) {
      open(live[live.length - 1]);
    } else {
      app.textContent = "Aucun puzzle disponible. Vériez bientôt!";
      drawErrors();
    }
  }

  function localDate(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function prettyDate(s) {
    return new Date(s + "T12:00:00").toLocaleDateString("fr-CA", { month: "long", day: "numeric", year: "numeric" });
  }

  // ----- Reading puzzles.txt -----
  function readPuzzles(text) {
    var list = [], current = null;
    text.split("\n").forEach(function (raw) {
      var line = raw.trim();
      if (!line || line.charAt(0) === "#") return;
      if (line.indexOf("===") === 0) {
        current = { date: line.slice(3).trim(), groups: [], bad: false };
        list.push(current);
        return;
      }
      if (!current) { errors.push("Ligne avant la première === date: " + line); return; }
      var colon = line.lastIndexOf(":");
      var words = line.slice(colon + 1).split(",").map(function (w) { return w.trim().toUpperCase(); }).filter(Boolean);
      if (colon < 1 || words.length !== 4) {
        current.bad = true;
        errors.push(current.date + ": : à besoin de 4 lignes de mots exactement. -> " + line);
        return;
      }
      current.groups.push({ name: line.slice(0, colon).trim(), words: words });
    });
    var seenDates = {};
    return list.filter(function (p) {
      var ok = !p.bad;
      var d = new Date(p.date + "T12:00:00");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date) || isNaN(d.getTime()) || localDate(d) !== p.date) { errors.push("Bad date: " + p.date); ok = false; }
      if (seenDates[p.date]) { errors.push("Date dupliquée: " + p.date); ok = false; }
      if (p.groups.length !== 4) { errors.push(p.date + ": à besoin de 4 lignes de catégories exactement."); ok = false; }
      var all = wordsOf(p);
      all.forEach(function (w, i) {
        if (all.indexOf(w) !== i) { errors.push(p.date + ": mot dupliqué: " + w); ok = false; }
      });
      if (ok) seenDates[p.date] = true;
      return ok;
    }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }

  function wordsOf(p) {
    return p.groups.reduce(function (all, g) { return all.concat(g.words); }, []);
  }

  // ----- Saved progress -----
  function key() { return "campus-clusters:" + puzzle.date; }

  function open(p) {
    puzzle = p;
    selected = [];
    message = "";
    state = load() || { order: shuffle(wordsOf(p).map(function (w, i) { return i; })), guesses: [] };
    save();
    draw();
  }

  // Progress is stored as word positions, so fixing a typo keeps players' progress.
  // If more than 4 words changed, it is treated as a new puzzle.
  function load() {
    try {
      var s = JSON.parse(window.localStorage.getItem(key()));
      var words = wordsOf(puzzle);
      var changed = words.filter(function (w) { return s.words.indexOf(w) === -1; }).length;
      return changed <= 4 ? { order: s.order, guesses: s.guesses } : null;
    } catch (e) { return null; }
  }

  function save() {
    if (previewDate !== null) return;
    try {
      window.localStorage.setItem(key(), JSON.stringify({ order: state.order, guesses: state.guesses, words: wordsOf(puzzle) }));
    } catch (e) { /* storage blocked: the game still works, it just won't remember */ }
  }

  // ----- Game logic -----
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function groupOf(i) { return Math.floor(i / 4); }

  function biggestMatch(guess) {
    var counts = [0, 0, 0, 0];
    guess.forEach(function (i) { counts[groupOf(i)]++; });
    return Math.max.apply(null, counts);
  }

  function solved() {
    return state.guesses.filter(function (g) { return biggestMatch(g) === 4; }).map(function (g) { return groupOf(g[0]); });
  }

  function mistakes() { return state.guesses.length - solved().length; }

  function submit() {
    var guess = selected.slice().sort(function (a, b) { return a - b; });
    var repeat = state.guesses.some(function (g) { return g.join() === guess.join(); });
    if (repeat) { message = "Vous avez déja essayé cette combinaison."; draw(); return; }
    state.guesses.push(guess);
    var best = biggestMatch(guess);
    if (best === 4) { selected = []; message = "Got it!"; }
    else { message = best === 3 ? "Très proche. Un mot n'appartient pas." : "Aucune liaison."; }
    save();
    draw();
  }

  // ----- Drawing the page -----
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, text, onClick, disabled) {
    var b = el("button", className, text);
    b.type = "button";
    b.disabled = !!disabled;
    b.addEventListener("click", onClick);
    return b;
  }

  function draw() {
    var words = wordsOf(puzzle);
    var found = solved();
    var won = found.length === 4;
    var lost = !won && mistakes() >= MAX_MISTAKES;
    app.textContent = "";
    // app.appendChild(el("h1", "cc-title", TITLE)); Edublogs a déja son propre titre
    app.appendChild(el("p", "cc-sub", "Puzzle pour le " + prettyDate(puzzle.date) + ". Trouvez 4 groupes de 4 mots."));

    if (SHOW_PAST_PUZZLES && live.length > 1) {
      var picker = el("selectionner");
      picker.setAttribute("aria-label", "Choisissez un puzzle");
      live.slice().reverse().forEach(function (p) {
        var option = el("option", "", prettyDate(p.date));
        option.value = p.date;
        option.selected = p === puzzle;
        picker.appendChild(option);
      });
      picker.addEventListener("changer", function () {
        open(live.filter(function (p) { return p.date === picker.value; })[0]);
      });
      app.appendChild(picker);
    }

    var shown = found.slice();
    if (lost) [0, 1, 2, 3].forEach(function (g) { if (shown.indexOf(g) === -1) shown.push(g); });
    shown.forEach(function (g) {
      var box = el("div", "cc-group cc-c" + g);
      box.appendChild(el("strong", "", puzzle.groups[g].name));
      box.appendChild(el("span", "", puzzle.groups[g].words.join(", ")));
      app.appendChild(box);
    });

    if (won || lost) {
      var end = won
        ? "Vous l'avez résous avec " + mistakes() + (mistakes() === 1 ? " erreur." : " erreurs.")
        : "Plus d'essais restants. Voici la solution:";
      app.appendChild(el("p", "cc-msg", end));
    } else {
      var grid = el("div", "cc-grid");
      state.order.filter(function (i) { return shown.indexOf(groupOf(i)) === -1; }).forEach(function (i) {
        var tile = button("cc-tile", words[i], function () {
          var at = selected.indexOf(i);
          if (at > -1) selected.splice(at, 1);
          else if (selected.length < 4) selected.push(i);
          message = "";
          draw();
          var again = app.querySelector('[data-i="' + i + '"]');
          if (again) again.focus({ preventScroll: true });
        });
        tile.setAttribute("data-i", i);
        tile.setAttribute("aria-pressed", selected.indexOf(i) > -1 ? "true" : "false");
        grid.appendChild(tile);
      });
      app.appendChild(grid);

      var msg = el("p", "cc-msg", message);
      msg.setAttribute("role", "status");
      app.appendChild(msg);
      app.appendChild(el("p", "cc-left", "essais restants: " + (MAX_MISTAKES - mistakes())));

      var actions = el("div", "cc-actions");
      actions.appendChild(button("cc-action", "Mélanger", function () { shuffle(state.order); save(); draw(); }));
      actions.appendChild(button("cc-action", "Déselectionner", function () { selected = []; message = ""; draw(); }, !selected.length));
      actions.appendChild(button("cc-action", "Soumettre", submit, selected.length !== 4));
      app.appendChild(actions);
      fitWords();
    }
    drawErrors();
  }

  // Shrink long words until they fit inside their tile.
  function fitWords() {
    Array.prototype.forEach.call(app.querySelectorAll(".cc-tile"), function (tile) {
      var size = 15;
      tile.style.fontSize = size + "px";
      while (size > 8 && tile.scrollWidth > tile.clientWidth) {
        size -= 1;
        tile.style.fontSize = size + "px";
      }
    });
  }

  function drawErrors() {
    if (!showErrors || !errors.length) return;
    var box = el("div", "cc-errors", "Problèmes dans puzzles.txt (visiteurs ne voient pas cette boite):");
    errors.forEach(function (e) { box.appendChild(el("div", "", e)); });
    app.appendChild(box);
  }

  window.addEventListener("resize", fitWords);
})();







(function () {
  "use strict";
  // ----- SETTINGS -----
  var TITLE = "Liaisons";
  var PUZZLE_FILE = "puzzles.txt";
  var MAX_MISTAKES = 4;
  var SHOW_PAST_PUZZLES = true;
  // --------------------

  var app = document.getElementById("jeux");
  var errors = [];
  var params = new URLSearchParams(window.location.search);

  // Preview: add ?cluster_date=2027-01-04 to the address to see a puzzle as if it were that day.
  // Add ?preview=true to see any problems in puzzles.txt.
  var previewDate = params.get("cluster_date");
  var showErrors = previewDate !== null || params.get("preview") === "true" || window.location.protocol === "file:";
  var today = previewDate || localDate(new Date());

  var live = puzzles.filter(function (p) { return p.date <= today; });
  var puzzle, state, selected = [], message = "";

  if (live.length) {
    open(live[live.length - 1]);
  } else {
    app.textContent = "Aucun puzzle disponible. Vériez bientôt!";
    drawErrors();
  }
  function localDate(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function prettyDate(s) {
    return new Date(s + "T12:00:00").toLocaleDateString("fr-CA", { month: "long", day: "numeric", year: "numeric" });
  }
  function readPuzzles(text) {
    var list = [], current = null;
    text.split("\n").forEach(function (raw) {
      var line = raw.trim();
      if (!line || line.charAt(0) === "#") return;
      if (line.indexOf("===") === 0) {
        current = { date: line.slice(3).trim(), groups: [], bad: false };
        list.push(current);
        return;
      }
      if (!current) { errors.push("Line before the first === date: " + line); return; }
      var colon = line.lastIndexOf(":");
      var words = line.slice(colon + 1).split(",").map(function (w) { return w.trim().toUpperCase(); }).filter(Boolean);
      if (colon < 1 || words.length !== 4) {
        current.bad = true;
        errors.push(current.date + ": à besoin de 'Category: et 4 mots exactement' -> " + line);
        return;
      }
      current.groups.push({ name: line.slice(0, colon).trim(), words: words });
    });
    var seenDates = {};
    return list.filter(function (p) {
      var ok = !p.bad;
      var d = new Date(p.date + "T12:00:00");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date) || isNaN(d.getTime()) || localDate(d) !== p.date) { errors.push("Date invalide: " + p.date); ok = false; }
      if (seenDates[p.date]) { errors.push("Date dupliquée: " + p.date); ok = false; }
      if (p.groups.length !== 4) { errors.push(p.date + ": à besoin de 4 lignes de mots exactement."); ok = false; }
      var all = wordsOf(p);
      all.forEach(function (w, i) {
        if (all.indexOf(w) !== i) { errors.push(p.date + ": Mot utilisé 2 fois: " + w); ok = false; }
      });
      if (ok) seenDates[p.date] = true;
      return ok;
    }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }
  function wordsOf(p) {
    return p.groups.reduce(function (all, g) { return all.concat(g.words); }, []);
  }
  function key() { return "liaisons:" + puzzle.date; }
  function open(p) {
    puzzle = p;
    selected = [];
    message = "";
    state = load() || { order: shuffle(wordsOf(p).map(function (w, i) { return i; })), guesses: [] };
    save();
    draw();
  }
  // Progress is stored as word positions, so fixing a typo keeps players' progress.
  // If more than 4 words changed, it is treated as a new puzzle.
  function load() {
    try {
      var s = JSON.parse(window.localStorage.getItem(key()));
      var words = wordsOf(puzzle);
      var changed = words.filter(function (w) { return s.words.indexOf(w) === -1; }).length;
      return changed <= 4 ? { order: s.order, guesses: s.guesses } : null;
    } catch (e) { return null; }
  }
  function save() {
    if (previewDate !== null) return;
    try {
      window.localStorage.setItem(key(), JSON.stringify({ order: state.order, guesses: state.guesses, words: wordsOf(puzzle) }));
    } catch (e) { /* storage blocked: the game still works, it just won't remember */ }
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function groupOf(i) { return Math.floor(i / 4); }
  function biggestMatch(guess) {
    var counts = [0, 0, 0, 0];
    guess.forEach(function (i) { counts[groupOf(i)]++; });
    return Math.max.apply(null, counts);
  }
  function solved() {
    return state.guesses.filter(function (g) { return biggestMatch(g) === 4; }).map(function (g) { return groupOf(g[0]); });
  }
  function mistakes() { return state.guesses.length - solved().length; }
  function submit() {
    var guess = selected.slice().sort(function (a, b) { return a - b; });
    var repeat = state.guesses.some(function (g) { return g.join() === guess.join(); });
    if (repeat) { message = "Vous avez déja essayé cette combinaison"; draw(); return; }
    state.guesses.push(guess);
    var best = biggestMatch(guess);
    if (best === 4) { selected = []; message = "Bravo!"; }
    else { message = best === 3 ? "Si proche! Un de ces mots n'appartient pas" : "Aucune liaison."; }
    save();
    draw();
  }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(className, text, onClick, disabled) {
    var b = el("button", className, text);
    b.type = "button";
    b.disabled = !!disabled;
    b.addEventListener("click", onClick);
    return b;
  }
  function draw() {
    var words = wordsOf(puzzle);
    var found = solved();
    var won = found.length === 4;
    var lost = !won && mistakes() >= MAX_MISTAKES;
    app.textContent = "";
    // app.appendChild(el("h2", "cc-title", TITLE)); - Edublogs a déja son propre titre pour la page
    app.appendChild(el("p", "cc-sub", "Puzzle pour le " + prettyDate(puzzle.date) + ". Trouvez 4 groupes de 4."));
    if (SHOW_PAST_PUZZLES && live.length > 1) {
      var picker = el("select");
      picker.setAttribute("aria-label", "Choose a puzzle");
      live.slice().reverse().forEach(function (p) {
        var option = el("option", "", prettyDate(p.date));
        option.value = p.date;
        option.selected = p === puzzle;
        picker.appendChild(option);
      });
      picker.addEventListener("change", function () {
        open(live.filter(function (p) { return p.date === picker.value; })[0]);
      });
      app.appendChild(picker);
    }
    var shown = found.slice();
    if (lost) [0, 1, 2, 3].forEach(function (g) { if (shown.indexOf(g) === -1) shown.push(g); });
    shown.forEach(function (g) {
      var box = el("div", "cc-group cc-c" + g);
      box.appendChild(el("strong", "", puzzle.groups[g].name));
      box.appendChild(el("span", "", puzzle.groups[g].words.join(", ")));
      app.appendChild(box);
    });
    if (won || lost) {
      var end = won ? "Vous l'avez résous avec " + mistakes() + (mistakes() === 1 ? " erreur." : " erreurs.") : "Aucun essai restant. Voici la solution.";
      app.appendChild(el("p", "cc-msg", end));
    } else {
      var grid = el("div", "cc-grid");
      state.order.filter(function (i) { return shown.indexOf(groupOf(i)) === -1; }).forEach(function (i) {
        var tile = button("cc-tile", words[i], function () {
          var at = selected.indexOf(i);
          if (at > -1) selected.splice(at, 1);
          else if (selected.length < 4) selected.push(i);
          message = "";
          draw();
          var again = app.querySelector('[data-i="' + i + '"]');
          if (again) again.focus({ preventScroll: true });
        });
        tile.setAttribute("data-i", i);
        tile.setAttribute("aria-pressed", selected.indexOf(i) > -1 ? "true" : "false");
        grid.appendChild(tile);
      });
      app.appendChild(grid);
      var msg = el("p", "cc-msg", message);
      msg.setAttribute("role", "status");
      app.appendChild(msg);
      app.appendChild(el("p", "cc-left", "Erreurs restantes: " + (MAX_MISTAKES - mistakes())));
      var actions = el("div", "cc-actions");
      actions.appendChild(button("cc-action", "Mélanger", function () { shuffle(state.order); save(); draw(); }));
      actions.appendChild(button("cc-action", "Desélectionner", function () { selected = []; message = ""; draw(); }, !selected.length));
      actions.appendChild(button("cc-action", "Soumettre", submit, selected.length !== 4));
      app.appendChild(actions);
      fitWords();
    }
    drawErrors();
  }
  // Shrink long words until they fit inside their tile.
  function fitWords() {
    Array.prototype.forEach.call(app.querySelectorAll(".cc-tile"), function (tile) {
      var size = 15;
      tile.style.fontSize = size + "px";
      while (size > 8 && tile.scrollWidth > tile.clientWidth) {
        size -= 1;
        tile.style.fontSize = size + "px";
      }
    });
  }
  function drawErrors() {
    if (!showErrors || !errors.length) return;
    var box = el("div", "cc-errors", "ERREURS DANS DES PUZZLES:");
    errors.forEach(function (e) { box.appendChild(el("div", "", e)); });
    app.appendChild(box);
  }
  window.addEventListener("resize", fitWords);
})();