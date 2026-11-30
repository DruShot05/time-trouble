// Functional Viz 1 (top half): blunder/severe-error rate vs. clock remaining,
// one line per selected rating band. Owns the d3.brushX that drives the
// linked first-error histogram and the board heatmap below it.

class ClockChart {
  constructor(parentId, data, dispatcher, bandColors, bandOrder) {
    this.parentId = parentId;
    this.data = data; // rows of blunder_by_clock.csv
    this.dispatcher = dispatcher;
    this.bandColors = bandColors;
    this.bandOrder = bandOrder;
    this.state = { bands: new Set(bandOrder), severity: "blunder", brushBins: null };
    this.initVis();
  }

  initVis() {
    const vis = this;
    vis.margin = { top: 20, right: 20, bottom: 50, left: 55 };
    vis.width = 1000 - vis.margin.left - vis.margin.right;
    vis.height = 340 - vis.margin.top - vis.margin.bottom;

    vis.svg = d3.select(`#${vis.parentId}`).append("svg")
      .attr("width", vis.width + vis.margin.left + vis.margin.right)
      .attr("height", vis.height + vis.margin.top + vis.margin.bottom);

    vis.g = vis.svg.append("g").attr("transform", `translate(${vis.margin.left},${vis.margin.top})`);

    // x: clock remaining share, 1.0 (100%) on the left, 0 on the right.
    vis.x = d3.scaleLinear().domain([1, 0]).range([0, vis.width]);
    vis.y = d3.scaleLinear().range([vis.height, 0]);

    vis.xAxisG = vis.g.append("g").attr("class", "axis").attr("transform", `translate(0,${vis.height})`);
    vis.yAxisG = vis.g.append("g").attr("class", "axis");

    vis.g.append("text").attr("class", "axis-title")
      .attr("x", vis.width / 2).attr("y", vis.height + 42).attr("text-anchor", "middle")
      .text("Clock remaining (share of starting time): time runs out →");
    vis.yAxisLabel = vis.g.append("text").attr("class", "axis-title")
      .attr("transform", `translate(-42,${vis.height / 2}) rotate(-90)`).attr("text-anchor", "middle")
      .text("Blunder rate (%)");

    vis.linesG = vis.g.append("g");
    vis.pointsG = vis.g.append("g");

    vis.brush = d3.brushX().extent([[0, 0], [vis.width, vis.height]]).on("end", (event) => vis.brushed(event));
    vis.brushG = vis.g.append("g").attr("class", "brush").call(vis.brush);

    vis.tooltip = d3.select("body").select(".tooltip.clock-tt").empty()
      ? d3.select("body").append("div").attr("class", "tooltip clock-tt").style("opacity", 0)
      : d3.select("body").select(".tooltip.clock-tt");

    vis.wrangleData();
  }

  brushed(event) {
    const vis = this;
    if (!event.selection) {
      vis.state.brushBins = null;
    } else {
      const [x0, x1] = event.selection;
      const shareHigh = vis.x.invert(x0);
      const shareLow = vis.x.invert(x1);
      const lowBin = Math.max(0, Math.floor(shareLow * 10));
      const highBin = Math.min(9, Math.ceil(shareHigh * 10) - 1);
      vis.state.brushBins = [lowBin, highBin];
    }
    vis.wrangleData(); // refresh this chart's own n-readout / brush-readout
    vis.dispatcher.call("brushChanged", null, vis.state.brushBins);
  }

  setBands(bands) { this.state.bands = bands; this.wrangleData(); }
  setSeverity(sev) { this.state.severity = sev; this.wrangleData(); }

  resetBrush() {
    this.state.brushBins = null;
    this.brushG.call(this.brush.move, null);
  }

  // Drives the "Relaxed" / "Time trouble" preset buttons — moves the real
  // D3 brush selection, which synchronously fires the same "end" handler
  // a manual drag would, so presets and dragging share one code path.
  setBrushByBins(bins) {
    const vis = this;
    const shareLow = bins[0] / 10, shareHigh = (bins[1] + 1) / 10;
    const x0 = vis.x(shareHigh), x1 = vis.x(shareLow);
    vis.brushG.call(vis.brush.move, [x0, x1]);
  }

  wrangleData() {
    const vis = this;
    const rateField = vis.state.severity === "severe" ? "severe_rate" : "blunder_rate";
    const countField = vis.state.severity === "severe" ? "severe" : "blunders";
    vis.series = vis.bandOrder
      .filter(b => vis.state.bands.has(b))
      .map(band => {
        const rows = vis.data.filter(d => d.band === band).sort((a, b) => a.clock_bin - b.clock_bin);
        return {
          band,
          points: rows.map(r => ({
            clock_bin: +r.clock_bin,
            share_mid: (+r.clock_bin + 0.5) / 10,
            rate: +r[rateField],
            moves: +r.moves,
            count: +r[countField],
            label: r.clock_bin_label,
          })),
        };
      });

    // n for current selection (bands x brushed bins, or all bins)
    let nMoves = 0;
    vis.series.forEach(s => s.points.forEach(p => {
      if (!vis.state.brushBins || (p.clock_bin >= vis.state.brushBins[0] && p.clock_bin <= vis.state.brushBins[1])) {
        nMoves += p.moves;
      }
    }));
    vis.nMoves = nMoves;

    vis.updateVis();
  }

  updateVis() {
    const vis = this;
    vis.yAxisLabel.text(vis.state.severity === "severe" ? "Severe-error rate (%)" : "Blunder rate (%)");

    const allRates = vis.series.flatMap(s => s.points.map(p => p.rate)).filter(r => !isNaN(r));
    vis.y.domain([0, (d3.max(allRates) || 1) * 1.2]);

    vis.xAxisG.call(d3.axisBottom(vis.x).tickFormat(d => `${Math.round(d * 100)}%`));
    vis.yAxisG.call(d3.axisLeft(vis.y).ticks(5).tickFormat(d => d + "%"));

    const line = d3.line().x(d => vis.x(d.share_mid)).y(d => vis.y(d.rate));

    const lines = vis.linesG.selectAll(".band-line").data(vis.series, d => d.band);
    lines.join(
      enter => enter.append("path").attr("class", "band-line")
        .attr("fill", "none").attr("stroke-width", 2.5)
        .attr("stroke", d => vis.bandColors[d.band])
        .attr("d", d => line(d.points)),
      update => update.attr("stroke", d => vis.bandColors[d.band]).attr("d", d => line(d.points)),
      exit => exit.remove()
    );

    const flatPoints = vis.series.flatMap(s => s.points.map(p => ({ ...p, band: s.band })));
    const points = vis.pointsG.selectAll("circle").data(flatPoints, d => d.band + "-" + d.clock_bin);
    points.join(
      enter => enter.append("circle")
        .attr("r", 4)
        .attr("fill", d => vis.bandColors[d.band])
        .attr("stroke", "white").attr("stroke-width", 1)
        .attr("cx", d => vis.x(d.share_mid))
        .attr("cy", d => vis.y(d.rate))
        .on("mouseenter", (event, d) => vis.showTooltip(event, d))
        .on("mouseleave", () => vis.tooltip.style("opacity", 0)),
      update => update.attr("cx", d => vis.x(d.share_mid)).attr("cy", d => vis.y(d.rate))
        .attr("fill", d => vis.bandColors[d.band]),
      exit => exit.remove()
    );

    const readoutEl = document.getElementById("clock-n-readout");
    readoutEl.textContent = `n = ${vis.nMoves.toLocaleString()} moves`;
    readoutEl.classList.toggle("small-sample", vis.nMoves < 500);
    if (vis.nMoves < 500) readoutEl.textContent += " (small sample)";

    const brushReadout = document.getElementById("brush-readout");
    if (vis.state.brushBins) {
      const [lowBin, highBin] = vis.state.brushBins;
      const highPct = (highBin + 1) * 10; // upper edge of the share range, % of clock left
      const lowPct = lowBin * 10;          // lower edge of the share range, % of clock left
      brushReadout.textContent = `Clock window: ${highPct}% → ${lowPct}% left`;
    } else {
      brushReadout.textContent = "Clock window: all moves";
    }

    vis.updateTakeaway();
  }

  updateTakeaway() {
    const vis = this;
    const metricLabel = vis.state.severity === "severe" ? "severe-error rate" : "blunder rate";
    const edges = vis.series.map(s => {
      const sorted = s.points.slice().sort((a, b) => a.clock_bin - b.clock_bin);
      return { band: s.band, full: sorted[sorted.length - 1].rate, empty: sorted[0].rate };
    }).filter(d => !isNaN(d.full) && !isNaN(d.empty));

    const el = document.getElementById("clock-text");
    if (!edges.length) {
      el.textContent = `Select at least one rating band to see how the ${metricLabel} changes as the clock runs down.`;
      return;
    }
    const steepest = edges.slice().sort((a, b) => (b.empty - b.full) - (a.empty - a.full))[0];
    el.textContent = edges.length === 1
      ? `For ${steepest.band}, the ${metricLabel} runs from ${steepest.full.toFixed(1)}% with most of the clock left to ${steepest.empty.toFixed(1)}% in the final 10%.`
      : `Every selected band's ${metricLabel} rises as the clock runs down; ${steepest.band} climbs the most, from ${steepest.full.toFixed(1)}% with most of the clock left to ${steepest.empty.toFixed(1)}% in the final 10%.`;
  }

  showTooltip(event, d) {
    const vis = this;
    const flavor = d.clock_bin === 0 ? `<span class="tooltip-flavor">⚑ flag-fall territory</span>` : "";
    vis.tooltip
      .html(`<strong>${d.band}</strong><br>Clock: ${d.label}<br>Rate: ${d.rate.toFixed(1)}%<br>n = ${d.moves.toLocaleString()} moves${flavor}`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }
}
