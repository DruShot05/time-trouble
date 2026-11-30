// "Guess the hotspot" mini-game that sits above the board heatmap (Viz 2).
// Reuses the FILES/RANKS/ALL_SQUARES constants from boardHeatmap.js (loaded
// first) and reads the ground-truth ranking from BoardHeatmap itself via
// getCanonicalBlunderRanking(), so the "real answer" always comes from the
// one place the actual blunder counts live — no parallel computation that
// could drift from the chart below it.
//
// One guess per page load, scored by chess king-move distance (Chebyshev
// distance on the file/rank grid) — a square's own natural "how far" metric.

class GuessGame {
  constructor(boardWrapId, panelId, resultId, boardHeatmap) {
    this.boardWrapId = boardWrapId;
    this.panelId = panelId;
    this.resultId = resultId;
    this.boardHeatmap = boardHeatmap;
    this.sq = 34;
    this.guessed = null;
    this.squareEls = new Map();
    this.initVis();
  }

  initVis() {
    const vis = this;
    const boardPx = vis.sq * 8;
    const labelPad = 16;

    const svg = d3.select(`#${vis.boardWrapId}`).append("svg")
      .attr("width", boardPx + labelPad * 2)
      .attr("height", boardPx + labelPad * 2);

    const g = svg.append("g").attr("transform", `translate(${labelPad},${labelPad})`);
    vis.markerG = g.append("g");

    FILES.forEach(file => {
      RANKS.forEach(rank => {
        const square = `${file}${rank}`;
        const x = FILES.indexOf(file) * vis.sq;
        const y = (8 - rank) * vis.sq;
        const isLight = (FILES.indexOf(file) + rank) % 2 === 0;
        const rect = g.append("rect")
          .attr("x", x).attr("y", y).attr("width", vis.sq).attr("height", vis.sq)
          .attr("class", (isLight ? "board-square-light" : "board-square-dark") + " guess-square")
          .attr("tabindex", 0)
          .attr("role", "button")
          .attr("aria-label", `Guess square ${square}`)
          .on("click", () => vis.makeGuess(square))
          .on("keydown", function (event) {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); vis.makeGuess(square); }
          });
        vis.squareEls.set(square, rect);
      });
    });

    FILES.forEach((file, fi) => {
      g.append("text").attr("class", "board-label")
        .attr("x", fi * vis.sq + vis.sq / 2).attr("y", boardPx + 14).attr("text-anchor", "middle")
        .text(file);
    });
    RANKS.forEach(rank => {
      g.append("text").attr("class", "board-label")
        .attr("x", -8).attr("y", (8 - rank) * vis.sq + vis.sq / 2).attr("dy", "0.35em").attr("text-anchor", "end")
        .text(rank);
    });
  }

  kingDistance(a, b) {
    const fileOf = s => s.charCodeAt(0) - 97;
    const rankOf = s => +s.slice(1);
    return Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));
  }

  makeGuess(square) {
    const vis = this;
    if (vis.guessed) return; // one guess — otherwise it's not really a guess
    vis.guessed = square;

    const ranked = vis.boardHeatmap.getCanonicalBlunderRanking();
    const hotspot = ranked[0];
    const guessEntry = ranked.find(r => r.square === square);
    const distance = vis.kingDistance(square, hotspot.square);

    vis.squareEls.get(square).attr("class", vis.squareEls.get(square).attr("class") + " board-guess-marker");
    if (hotspot.square !== square) {
      vis.squareEls.get(hotspot.square).attr("class", vis.squareEls.get(hotspot.square).attr("class") + " board-hotspot-marker");
    }
    vis.squareEls.forEach(el => el.attr("tabindex", null).style("cursor", "default"));

    document.getElementById(vis.panelId).classList.add("guessed");
    const resultEl = document.getElementById(vis.resultId);
    resultEl.hidden = false;

    const hotspotPct = (hotspot.share * 100).toFixed(1);
    const guessPct = (guessEntry.share * 100).toFixed(1);
    let verdict;
    if (distance === 0) {
      verdict = `&#127919; Bullseye! <strong>${square}</strong> really is the hotspot, soaking up ${hotspotPct}% of all blunders.`;
    } else if (distance === 1) {
      verdict = `So close! You picked <strong>${square}</strong> (${guessPct}%). The real hotspot is <strong>${hotspot.square}</strong> at ${hotspotPct}%, just one king-move away.`;
    } else {
      verdict = `You picked <strong>${square}</strong> (${guessPct}% of blunders). The real hotspot is <strong>${hotspot.square}</strong> at ${hotspotPct}%, ${distance} king-moves off. The heatmap below has the full picture.`;
    }
    resultEl.innerHTML = verdict;
  }
}
