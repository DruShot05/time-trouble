// 100%-stacked severity mix per band, with a toggle between "share of all
// moves" and "share of errors only", click-to-trace one severity tier
// across every band and phase, and a phase small multiple built from the
// same per-square counts that drive the board heatmap (squares.csv has no
// finer centipawn buckets, so the phase view only distinguishes
// no-error / 100-299cp / 300cp+).

// Reserved status palette (good -> warning -> serious -> critical), not a
// one-off ramp — severity genuinely is a good/bad state, so it wears status
// colors rather than "series N" categorical ones. Warning and serious sit
// under 3:1 contrast against the page by design (see the dataviz skill's
// status-palette note), so every tier also carries an icon + text label —
// meaning never rides on hue alone.
const SEVERITY_COLORS = {
  no_error: "#0CA30C",
  mid1: "#FAB219",
  mid2: "#EC835A",
  mid: "#EC835A",
  severe: "#D03B3B",
};
const SEVERITY_ICONS = {
  no_error: "&#10003;",   // check
  mid1: "&#8226;",        // small dot
  mid2: "!",
  mid: "!",
  severe: "&#8252;",      // double exclamation
};
const SEVERITY_LABELS = {
  no_error: "No error (<100cp)",
  mid1: "100–199cp",
  mid2: "200–299cp",
  mid: "100–299cp",
  severe: "300cp+ (disaster)",
};

class SeverityChart {
  constructor(parentId, phaseParentId, severityRows, squareRows, bandColors, bandOrder) {
    this.parentId = parentId;
    this.phaseParentId = phaseParentId;
    this.bandColors = bandColors;
    this.bandOrder = bandOrder;
    this.state = { basis: "all", highlight: null };

    this.byBand = new Map(severityRows.map(r => [r.band, {
      band: r.band, moves: +r.moves,
      no_error: +r.share_no_error, mid1: +r.share_100_199,
      mid2: +r.share_200_299, severe: +r.share_300_plus,
    }]));

    const phaseAgg = new Map();
    squareRows.forEach(r => {
      const key = r.band + "|" + r.phase;
      if (!phaseAgg.has(key)) phaseAgg.set(key, { band: r.band, phase: r.phase, moves: 0, blunders: 0, severe: 0 });
      const e = phaseAgg.get(key);
      e.moves += +r.moves; e.blunders += +r.blunders; e.severe += +r.severe;
    });
    this.phaseOrder = ["opening", "middlegame", "endgame"];
    this.byBandPhase = Array.from(phaseAgg.values());

    this.initVis();
  }

  initVis() {
    const vis = this;
    vis.margin = { top: 20, right: 30, bottom: 40, left: 55 };
    vis.width = 1000 - vis.margin.left - vis.margin.right;
    vis.height = 300 - vis.margin.top - vis.margin.bottom;

    vis.svg = d3.select(`#${vis.parentId}`).append("svg")
      .attr("width", vis.width + vis.margin.left + vis.margin.right)
      .attr("height", vis.height + vis.margin.top + vis.margin.bottom);
    vis.g = vis.svg.append("g").attr("transform", `translate(${vis.margin.left},${vis.margin.top})`);

    vis.x = d3.scaleBand().domain(vis.bandOrder).range([0, vis.width]).padding(0.35);
    vis.y = d3.scaleLinear().domain([0, 1]).range([vis.height, 0]);

    vis.xAxisG = vis.g.append("g").attr("class", "axis").attr("transform", `translate(0,${vis.height})`);
    vis.yAxisG = vis.g.append("g").attr("class", "axis");
    vis.g.append("text").attr("class", "axis-title")
      .attr("x", vis.width / 2).attr("y", vis.height + 36).attr("text-anchor", "middle")
      .text("Rating band");

    vis.barsG = vis.g.append("g");
    vis.valueLabelsG = vis.g.append("g");

    vis.tooltip = d3.select("body").select(".tooltip.severity-tt").empty()
      ? d3.select("body").append("div").attr("class", "tooltip severity-tt").style("opacity", 0)
      : d3.select("body").select(".tooltip.severity-tt");

    vis.phaseRoot = d3.select(`#${vis.phaseParentId}`);

    vis.wrangleData();
  }

  setBasis(basis) { this.state.basis = basis; this.wrangleData(); }

  toggleHighlight(key) {
    this.state.highlight = this.state.highlight === key ? null : key;
    this.updateVis();
    this.updateLegend();
    this.updatePhaseCharts();
  }

  highlightMatches(key) {
    const h = this.state.highlight;
    if (!h) return true;
    if (key === "mid") return h === "mid1" || h === "mid2";
    return h === key;
  }

  wrangleData() {
    const vis = this;
    vis.keys = vis.state.basis === "all" ? ["no_error", "mid1", "mid2", "severe"] : ["mid1", "mid2", "severe"];

    vis.stacks = vis.bandOrder.map(band => {
      const d = vis.byBand.get(band);
      let values;
      if (vis.state.basis === "all") {
        values = { no_error: d.no_error, mid1: d.mid1, mid2: d.mid2, severe: d.severe };
      } else {
        const total = d.mid1 + d.mid2 + d.severe;
        values = { mid1: total ? d.mid1 / total : 0, mid2: total ? d.mid2 / total : 0, severe: total ? d.severe / total : 0 };
      }
      let acc = 0;
      const segments = vis.keys.map(k => {
        const v = values[k];
        const seg = { band, key: k, value: v, y0: acc, y1: acc + v };
        acc += v;
        return seg;
      });
      return { band, segments, moves: d.moves };
    });

    vis.totalMoves = d3.sum(vis.stacks, s => s.moves);

    vis.updateVis();
    vis.updateLegend();
    vis.updatePhaseCharts();
    vis.updateText();
  }

  updateVis() {
    const vis = this;
    vis.xAxisG.call(d3.axisBottom(vis.x));
    vis.yAxisG.call(d3.axisLeft(vis.y).ticks(5).tickFormat(d3.format(".0%")));

    const t = vis.svg.transition().duration(400);
    const allSegments = vis.stacks.flatMap(s => s.segments);

    const rects = vis.barsG.selectAll("rect").data(allSegments, d => d.band + "-" + d.key);
    rects.join(
      enter => enter.append("rect")
        .attr("x", d => vis.x(d.band)).attr("width", vis.x.bandwidth())
        .attr("y", vis.height).attr("height", 0)
        .attr("fill", d => SEVERITY_COLORS[d.key])
        .attr("stroke", "#F5F3EE").attr("stroke-width", 2)
        .style("cursor", "pointer")
        .on("click", (event, d) => vis.toggleHighlight(d.key))
        .on("mouseenter", (event, d) => vis.showTooltip(event, d))
        .on("mouseleave", () => vis.tooltip.style("opacity", 0))
        .call(enter => enter.transition(t)
          .attr("y", d => vis.y(d.y1)).attr("height", d => vis.y(d.y0) - vis.y(d.y1))),
      update => update
        .on("click", (event, d) => vis.toggleHighlight(d.key))
        .call(update => update.transition(t)
          .attr("x", d => vis.x(d.band)).attr("width", vis.x.bandwidth())
          .attr("y", d => vis.y(d.y1)).attr("height", d => vis.y(d.y0) - vis.y(d.y1))),
      exit => exit.call(exit => exit.transition(t).attr("height", 0).attr("y", vis.height).remove())
    ).attr("fill-opacity", d => vis.highlightMatches(d.key) ? 1 : 0.25);

    const labelData = vis.state.highlight ? allSegments.filter(d => vis.highlightMatches(d.key)) : [];
    const labels = vis.valueLabelsG.selectAll("text").data(labelData, d => d.band + "-" + d.key);
    labels.join(
      enter => enter.append("text").attr("class", "value-label")
        .attr("x", d => vis.x(d.band) + vis.x.bandwidth() / 2).attr("text-anchor", "middle")
        .attr("y", d => (vis.y(d.y0) + vis.y(d.y1)) / 2).attr("dy", "0.32em")
        .text(d => `${(d.value * 100).toFixed(1)}%`),
      update => update
        .attr("x", d => vis.x(d.band) + vis.x.bandwidth() / 2)
        .attr("y", d => (vis.y(d.y0) + vis.y(d.y1)) / 2)
        .text(d => `${(d.value * 100).toFixed(1)}%`),
      exit => exit.remove()
    );

    document.getElementById("severity-n-readout").textContent = `n = ${vis.totalMoves.toLocaleString()} moves`;
  }

  updateLegend() {
    const vis = this;
    const legend = d3.select("#severity-legend");
    const items = legend.selectAll(".legend-chip").data(vis.keys, k => k);
    items.join(
      enter => enter.append("button").attr("class", "legend-chip")
        .on("click", (event, k) => vis.toggleHighlight(k))
        .html(k => `<span class="legend-swatch" style="background:${SEVERITY_COLORS[k]}"></span><span class="legend-icon" aria-hidden="true">${SEVERITY_ICONS[k]}</span>${SEVERITY_LABELS[k]}`),
      update => update
        .on("click", (event, k) => vis.toggleHighlight(k))
        .html(k => `<span class="legend-swatch" style="background:${SEVERITY_COLORS[k]}"></span><span class="legend-icon" aria-hidden="true">${SEVERITY_ICONS[k]}</span>${SEVERITY_LABELS[k]}`),
      exit => exit.remove()
    ).classed("active", k => vis.state.highlight === k);
  }

  updatePhaseCharts() {
    const vis = this;
    vis.phaseRoot.selectAll("*").remove();

    const miniW = 230, miniH = 150;
    const margin = { top: 24, right: 8, bottom: 22, left: 8 };
    const innerW = miniW - margin.left - margin.right;
    const innerH = miniH - margin.top - margin.bottom;
    const x = d3.scaleBand().domain(vis.bandOrder).range([0, innerW]).padding(0.25);
    const y = d3.scaleLinear().domain([0, 1]).range([innerH, 0]);

    vis.phaseOrder.forEach(phase => {
      const wrap = vis.phaseRoot.append("div").attr("class", "mini-chart");
      wrap.append("div").attr("class", "mini-chart-title").text(phase[0].toUpperCase() + phase.slice(1));
      const svg = wrap.append("svg").attr("width", miniW).attr("height", miniH);
      const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

      const stacks = vis.bandOrder.map(band => {
        const row = vis.byBandPhase.find(r => r.band === band && r.phase === phase) || { moves: 0, blunders: 0, severe: 0 };
        const no_error = row.moves ? (row.moves - row.blunders) / row.moves : 0;
        const mid = row.moves ? (row.blunders - row.severe) / row.moves : 0;
        const severe = row.moves ? row.severe / row.moves : 0;

        let values, keys;
        if (vis.state.basis === "all") {
          keys = ["no_error", "mid", "severe"];
          values = { no_error, mid, severe };
        } else {
          const total = mid + severe;
          keys = ["mid", "severe"];
          values = { mid: total ? mid / total : 0, severe: total ? severe / total : 0 };
        }
        let acc = 0;
        return keys.map(k => {
          const v = values[k];
          const seg = { band, phase, key: k, value: v, y0: acc, y1: acc + v, moves: row.moves };
          acc += v;
          return seg;
        });
      }).flat();

      g.selectAll("rect").data(stacks).join("rect")
        .attr("x", d => x(d.band)).attr("width", x.bandwidth())
        .attr("y", d => y(d.y1)).attr("height", d => y(d.y0) - y(d.y1))
        .attr("fill", d => SEVERITY_COLORS[d.key])
        .attr("stroke", "#F5F3EE").attr("stroke-width", 1.5)
        .attr("fill-opacity", d => vis.highlightMatches(d.key) ? 1 : 0.25)
        .style("cursor", "pointer")
        .on("click", (event, d) => vis.toggleHighlight(d.key === "mid" ? "mid1" : d.key))
        .on("mouseenter", (event, d) => vis.showMiniTooltip(event, d))
        .on("mouseleave", () => vis.tooltip.style("opacity", 0));

      g.selectAll(".board-label").data(vis.bandOrder).join("text")
        .attr("class", "board-label")
        .attr("x", d => x(d) + x.bandwidth() / 2).attr("y", innerH + 14).attr("text-anchor", "middle")
        .attr("fill", d => vis.bandColors[d])
        .text(d => d.split("-")[0]);
    });
  }

  // Shared by updateText() and the "make your prediction" game below, so
  // the chart's own stated conclusion and the game's verdict can never
  // drift apart — both read the exact same comparison.
  computeSeverityShift() {
    const vis = this;
    const lo = vis.byBand.get(vis.bandOrder[0]);
    const hi = vis.byBand.get(vis.bandOrder[vis.bandOrder.length - 1]);
    const severeDrop = (lo.severe - hi.severe) / lo.severe;
    const midDrop = (lo.mid1 - hi.mid1) / lo.mid1;
    return { lo, hi, severeDrop, midDrop, favorsLessBadly: severeDrop > midDrop + 0.05 };
  }

  updateText() {
    const vis = this;
    const { lo, hi, severeDrop, midDrop, favorsLessBadly } = vis.computeSeverityShift();
    const pattern = favorsLessBadly
      ? `mostly by cutting their worst blunders (disaster share falls ${(severeDrop * 100).toFixed(0)}% relative, vs ${(midDrop * 100).toFixed(0)}% for smaller 100–199cp errors)`
      : `fairly evenly across severities, not just by avoiding the worst blunders`;
    document.getElementById("severity-text").textContent =
      `From ${lo.band} to ${hi.band}, the no-error share rises from ${(lo.no_error * 100).toFixed(1)}% to ${(hi.no_error * 100).toFixed(1)}% of moves. Stronger players cut errors ${pattern}.`;
  }

  // "Make your prediction" game: a guess made before the chart renders,
  // judged against the exact same computation the chart's own takeaway
  // sentence uses.
  judgePrediction(choice) {
    const vis = this;
    const { favorsLessBadly } = vis.computeSeverityShift();
    const correctChoice = favorsLessBadly ? "less-badly" : "less";
    const correct = choice === correctChoice;
    const verdictEl = document.getElementById("predict-verdict");
    const explain = favorsLessBadly
      ? `the data leans toward "less badly": stronger players disproportionately cut their worst blunders`
      : `the data leans toward "less, period": the whole error curve shifts down fairly evenly`;
    verdictEl.hidden = false;
    verdictEl.innerHTML = correct
      ? `<strong>Nailed it.</strong> ${explain}. Full breakdown below.`
      : `<strong>Good guess, not quite.</strong> Actually, ${explain}. Full breakdown below.`;
  }

  showTooltip(event, d) {
    const vis = this;
    const band = vis.byBand.get(d.band);
    vis.tooltip
      .html(`<strong>${d.band}</strong><br>${SEVERITY_LABELS[d.key]}: ${(d.value * 100).toFixed(1)}%<br>n = ${band.moves.toLocaleString()} moves in band`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }

  showMiniTooltip(event, d) {
    const vis = this;
    vis.tooltip
      .html(`<strong>${d.band}</strong> · ${d.phase}<br>${SEVERITY_LABELS[d.key]}: ${(d.value * 100).toFixed(1)}%<br>n = ${d.moves.toLocaleString()} moves`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }
}
