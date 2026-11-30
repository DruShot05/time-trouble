// Owns shared state (selected bands, clock brush) and wires every chart
// together through a dispatcher, plus fills in every narrative number
// from the aggregated data files (no hard-coded statistics in the HTML).

const BAND_ORDER = ["800-999", "1000-1199", "1200-1399", "1400-1599", "1600-1799"];
// One hue, monotone lightness — bands are an ordinal variable (they have a
// real order), not a nominal category, and this exact ramp is validated
// against this page's background with scripts/validate_palette.js --ordinal.
const BAND_COLORS = {
  "800-999": "#6DA7EC",
  "1000-1199": "#3987E5",
  "1200-1399": "#256ABF",
  "1400-1599": "#184F95",
  "1600-1799": "#0D366B",
};

Promise.all([
  d3.json("data/summary.json"),
  d3.csv("data/blunder_by_band.csv", d3.autoType),
  d3.csv("data/blunder_by_clock.csv", d3.autoType),
  d3.csv("data/clock_groups.csv", d3.autoType),
  d3.csv("data/first_severe.csv", d3.autoType),
  d3.csv("data/squares.csv", d3.autoType),
  d3.csv("data/openings.csv", d3.autoType),
  d3.csv("data/severity_mix.csv", d3.autoType),
]).then(([summary, blunderByBand, blunderByClock, clockGroups, firstSevere, squares, openings, severityMix]) => {
  init(summary, blunderByBand, blunderByClock, clockGroups, firstSevere, squares, openings, severityMix);
}).catch(err => {
  console.error("Failed to load site data:", err);
});

function init(summary, blunderByBand, blunderByClock, clockGroups, firstSevere, squares, openings, severityMix) {
  const dispatcher = d3.dispatch("bandsChanged", "brushChanged", "severityChanged", "layerChanged", "phaseChanged", "smallMultiplesChanged", "reset");
  let selectedBands = new Set(BAND_ORDER);

  // ---- narrative text from data (no hard-coded numbers in HTML) ----
  document.getElementById("hero-subtitle").textContent =
    `${summary.total_games.toLocaleString()} real games keep saying the same thing: give a strong player too little time, and they start playing like someone much weaker. Here's the proof, and what to actually do about it.`;

  const lo = blunderByBand.find(d => d.band === "800-999");
  const hi = blunderByBand.find(d => d.band === "1600-1799");
  const le10 = clockGroups.find(d => d.band === "1600-1799" && d.group === "le10");

  const fullClockRows = blunderByClock.filter(d => d.clock_bin === 9);
  const emptyClockRows = blunderByClock.filter(d => d.clock_bin === 0);
  const fullClockRate = (d3.sum(fullClockRows, d => d.blunders) / d3.sum(fullClockRows, d => d.moves)) * 100;
  const emptyClockRate = (d3.sum(emptyClockRows, d => d.blunders) / d3.sum(emptyClockRows, d => d.moves)) * 100;
  document.getElementById("clock-lead").textContent =
    `Averaged across every rating band, the blunder rate climbs from ${fullClockRate.toFixed(1)}% with most of the clock still on the board to ${emptyClockRate.toFixed(1)}% in the final 10%: nearly ${(emptyClockRate / fullClockRate).toFixed(1)}× higher. The chart below breaks that climb out by band.`;
  document.getElementById("rec-1").textContent =
    `Set a time goal before critical positions. At ≤10% of the clock, 1600–1799 players blunder at ${le10.blunder_rate.toFixed(1)}%, nearly as often as 800–999 players with plenty of time left.`;
  document.getElementById("rec-2").textContent =
    `Separate time-trouble mistakes from calculation mistakes when you review a loss. Blunder rate rises at every rating band as the clock runs down, so a mistake at move 35 with two minutes left deserves a different fix than one at move 15 with the full clock.`;
  document.getElementById("rec-3").textContent =
    `Practice with increasingly tight clocks, not just untimed puzzles. If your blunder rate still spikes once you're down to the final 10% of the clock, that's the habit worth drilling next.`;

  document.getElementById("methods-text").textContent =
    `Based on ${summary.total_games.toLocaleString()} rated Lichess games and ${summary.total_evaluated_moves.toLocaleString()} evaluated moves ` +
    `by players rated 800–1799, recorded ${summary.date_range.start}${summary.date_range.start !== summary.date_range.end ? " to " + summary.date_range.end : ""}. ` +
    `Blunder = centipawn loss ≥ ${summary.definitions.blunder_cp_loss}; severe error = centipawn loss ≥ ${summary.definitions.severe_cp_loss}, for the player who moved.`;

  // ---- static charts ----
  drawHookChart(clockGroups, BAND_COLORS);
  drawSkillChart(blunderByBand, BAND_COLORS, BAND_ORDER);

  // ---- band chips (shared by Viz 1 and Viz 2) ----
  // Identity lives in the dot, not in the chip's own background — white
  // text on the lightest band step fails contrast (2.5:1), so the band
  // name always renders in the standard text ink instead.
  const chipContainer = d3.select("#band-chips");
  chipContainer.selectAll(".band-chip")
    .data(BAND_ORDER)
    .join("button")
    .attr("class", "band-chip active")
    .attr("aria-pressed", "true")
    .html(d => `<span class="band-chip-dot" style="background:${BAND_COLORS[d]}"></span>${d}`)
    .on("click", function (event, band) {
      if (selectedBands.has(band)) {
        if (selectedBands.size === 1) return; // at least one band always stays selected
        selectedBands.delete(band);
      } else {
        selectedBands.add(band);
      }
      d3.select(this).classed("active", selectedBands.has(band)).attr("aria-pressed", selectedBands.has(band));
      dispatcher.call("bandsChanged", null, new Set(selectedBands));
    });

  // ---- severity toggle (Viz 1) ----
  d3.selectAll("#severity-toggle .toggle-btn").on("click", function () {
    d3.selectAll("#severity-toggle .toggle-btn").classed("active", false);
    d3.select(this).classed("active", true);
    dispatcher.call("severityChanged", null, this.dataset.value);
  });

  // ---- layer toggle (Viz 2) ----
  d3.selectAll("#layer-toggle .toggle-btn").on("click", function () {
    d3.selectAll("#layer-toggle .toggle-btn").classed("active", false);
    d3.select(this).classed("active", true);
    dispatcher.call("layerChanged", null, this.dataset.value);
  });

  // ---- phase toggle (Viz 2) ----
  d3.selectAll("#phase-toggle .toggle-btn").on("click", function () {
    d3.selectAll("#phase-toggle .toggle-btn").classed("active", false);
    d3.select(this).classed("active", true);
    dispatcher.call("phaseChanged", null, this.dataset.value);
  });

  // ---- small multiples toggle (Viz 2) ----
  d3.select("#small-multiples-toggle").on("change", function () {
    dispatcher.call("smallMultiplesChanged", null, this.checked);
  });

  // ---- instantiate charts ----
  const clockChart = new ClockChart("clock-chart", blunderByClock, dispatcher, BAND_COLORS, BAND_ORDER);
  const firstErrorChart = new FirstErrorChart("first-error-chart", firstSevere, dispatcher, BAND_COLORS, BAND_ORDER);
  const boardHeatmap = new BoardHeatmap("board-heatmap", squares, dispatcher, BAND_COLORS, BAND_ORDER);

  dispatcher.on("bandsChanged.clock", bands => clockChart.setBands(bands));
  dispatcher.on("bandsChanged.first", bands => firstErrorChart.setBands(bands));
  dispatcher.on("bandsChanged.board", bands => boardHeatmap.setBands(bands));

  dispatcher.on("brushChanged.first", bins => firstErrorChart.setBrushBins(bins));
  dispatcher.on("brushChanged.board", bins => boardHeatmap.setBrushBins(bins));

  dispatcher.on("severityChanged.clock", sev => clockChart.setSeverity(sev));
  dispatcher.on("layerChanged.board", layer => boardHeatmap.setLayer(layer));
  dispatcher.on("phaseChanged.board", phase => boardHeatmap.setPhase(phase));
  dispatcher.on("smallMultiplesChanged.board", on => boardHeatmap.setSmallMultiples(on));

  // ---- clock chart quick-jump presets: same brush, same code path a
  // manual drag uses, just triggered by a click (and keyboard-operable) ----
  document.getElementById("preset-relaxed").addEventListener("click", () => {
    clockChart.setBrushByBins([5, 9]); // >50% of the clock left
  });
  document.getElementById("preset-trouble").addEventListener("click", () => {
    clockChart.setBrushByBins([0, 0]); // <=10% of the clock left
  });

  // ---- guess-the-hotspot mini-game, layered on top of the board heatmap ----
  new GuessGame("guess-board-wrap", "guess-game-panel", "guess-game-result", boardHeatmap);

  // ---- openings: popularity-vs-performance scatter ----
  const openingsChart = new OpeningsChart("openings-chart", openings, BAND_COLORS, BAND_ORDER);
  d3.select("#openings-band-select").on("change", function () { openingsChart.setView(this.value); });

  // ---- severity mix: stacked bar + phase small multiples ----
  const severityChart = new SeverityChart("severity-chart", "severity-phase-charts", severityMix, squares, BAND_COLORS, BAND_ORDER);
  d3.selectAll("#severity-basis-toggle .toggle-btn").on("click", function () {
    d3.selectAll("#severity-basis-toggle .toggle-btn").classed("active", false);
    d3.select(this).classed("active", true);
    severityChart.setBasis(this.dataset.value);
  });

  // ---- "make your prediction" game, judged against the chart's own math ----
  document.getElementById("predict-less").addEventListener("click", function () {
    d3.selectAll(".predict-btn").classed("chosen", false);
    d3.select(this).classed("chosen", true);
    severityChart.judgePrediction("less");
  });
  document.getElementById("predict-less-badly").addEventListener("click", function () {
    d3.selectAll(".predict-btn").classed("chosen", false);
    d3.select(this).classed("chosen", true);
    severityChart.judgePrediction("less-badly");
  });

  // ---- Message section: rating-gap slope chart ----
  const slopeChart = new SlopeChart("slope-chart", blunderByClock, BAND_COLORS, BAND_ORDER);

  // ---- reset button ----
  document.getElementById("reset-btn").addEventListener("click", () => {
    selectedBands = new Set(BAND_ORDER);
    chipContainer.selectAll(".band-chip").classed("active", true);
    clockChart.resetBrush();
    dispatcher.call("bandsChanged", null, new Set(selectedBands));
    dispatcher.call("brushChanged", null, null);
  });
}
