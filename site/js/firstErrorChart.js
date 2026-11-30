// Linked chart below the clock chart: for games where a player made at
// least one severe error, one line per selected band shows the share of
// those games whose FIRST severe error landed in each move-number bin.
// A curve shifted right = that band typically survives longer before its
// first big mistake. Dashed ticks mark each band's median move.
//
// Brushing the clock chart above adds a dashed subset curve per band
// (games whose first error also fell in that clock window) and updates
// a plain-language readout (#first-error-brush-readout) built from the
// same clkN_count fields.

function moveBinSortKey(label) {
  if (label.endsWith("+")) return 10000;
  return +label.split("-")[0];
}

function medianBinLabel(median) {
  if (median > 60) return "61+";
  const lo = Math.floor((median - 1) / 5) * 5 + 1;
  return `${lo}-${lo + 4}`;
}

class FirstErrorChart {
  constructor(parentId, data, dispatcher, bandColors, bandOrder) {
    this.parentId = parentId;
    this.data = data; // rows of first_severe.csv
    this.dispatcher = dispatcher;
    this.bandColors = bandColors;
    this.bandOrder = bandOrder;
    this.state = { bands: new Set(bandOrder), brushBins: null };
    this.binLabels = Array.from(new Set(data.map(d => d.move_bin))).sort((a, b) => moveBinSortKey(a) - moveBinSortKey(b));
    this.initVis();
  }

  initVis() {
    const vis = this;
    vis.margin = { top: 28, right: 20, bottom: 50, left: 55 };
    vis.width = 1000 - vis.margin.left - vis.margin.right;
    vis.height = 300 - vis.margin.top - vis.margin.bottom;

    vis.svg = d3.select(`#${vis.parentId}`).append("svg")
      .attr("width", vis.width + vis.margin.left + vis.margin.right)
      .attr("height", vis.height + vis.margin.top + vis.margin.bottom);

    vis.g = vis.svg.append("g").attr("transform", `translate(${vis.margin.left},${vis.margin.top})`);

    vis.x = d3.scalePoint().domain(vis.binLabels).range([0, vis.width]).padding(0.5);
    vis.y = d3.scaleLinear().range([vis.height, 0]);

    vis.xAxisG = vis.g.append("g").attr("class", "axis").attr("transform", `translate(0,${vis.height})`);
    vis.yAxisG = vis.g.append("g").attr("class", "axis");

    vis.g.append("text").attr("class", "axis-title")
      .attr("x", vis.width / 2).attr("y", vis.height + 42).attr("text-anchor", "middle")
      .text("Move number of the first disaster (5-move bins)");
    vis.g.append("text").attr("class", "axis-title")
      .attr("transform", `translate(-42,${vis.height / 2}) rotate(-90)`).attr("text-anchor", "middle")
      .text("Share of games with a disaster");

    vis.areasG = vis.g.append("g");
    vis.linesG = vis.g.append("g");
    vis.pointsG = vis.g.append("g");
    vis.windowLinesG = vis.g.append("g");
    vis.windowPointsG = vis.g.append("g");
    vis.medianG = vis.g.append("g");

    vis.medianLegend = d3.select(`#${vis.parentId}`).append("div").attr("class", "median-legend");

    vis.tooltip = d3.select("body").select(".tooltip.fe-tt").empty()
      ? d3.select("body").append("div").attr("class", "tooltip fe-tt").style("opacity", 0)
      : d3.select("body").select(".tooltip.fe-tt");

    vis.wrangleData();
  }

  setBands(bands) { this.state.bands = bands; this.wrangleData(); }
  setBrushBins(bins) { this.state.brushBins = bins; this.wrangleData(); }

  wrangleData() {
    const vis = this;

    const [lo, hi] = vis.state.brushBins || [null, null];

    vis.series = vis.bandOrder.filter(b => vis.state.bands.has(b)).map(band => {
      const rows = vis.data.filter(d => d.band === band).sort((a, b) => moveBinSortKey(a.move_bin) - moveBinSortKey(b.move_bin));
      const totalGames = d3.sum(rows, r => +r.games);
      return {
        band,
        totalGames,
        median: rows.length ? +rows[0].band_median_move : null,
        points: rows.map(r => ({ move_bin: r.move_bin, share: +r.games_share, games: +r.games })),
        // same x-axis, filtered to games whose first error ALSO happened
        // within the brushed clock window — a direct subset of the main
        // curve, so it's directly comparable rather than a second axis
        windowPoints: vis.state.brushBins ? rows.map(r => {
          let windowGames = 0;
          for (let k = lo; k <= hi; k++) windowGames += +r[`clk${k}_count`];
          return { move_bin: r.move_bin, share: totalGames ? windowGames / totalGames : 0, games: windowGames };
        }) : null,
      };
    });

    // median ticks, spread horizontally within a bin when more than one band lands there
    vis.medianTicks = vis.series.filter(s => s.median != null).map(s => ({ band: s.band, median: s.median, binLabel: medianBinLabel(s.median) }));
    const countInBin = new Map();
    vis.medianTicks.forEach(d => countInBin.set(d.binLabel, (countInBin.get(d.binLabel) || 0) + 1));
    const seenInBin = new Map();
    vis.medianTicks.forEach(d => {
      const idx = seenInBin.get(d.binLabel) || 0;
      d.slot = idx; d.slotCount = countInBin.get(d.binLabel);
      seenInBin.set(d.binLabel, idx + 1);
    });

    // plain-language clock-window readout, built from the same
    // per-clock-bin counts that drive the dashed subset curve above
    const rows = vis.data.filter(d => vis.state.bands.has(d.band));
    const totalGames = d3.sum(rows, r => +r.games);
    let inWindow = 0;
    if (vis.state.brushBins) {
      const [lo, hi] = vis.state.brushBins;
      rows.forEach(r => { for (let k = lo; k <= hi; k++) inWindow += +r[`clk${k}_count`]; });
    }
    vis.brushReadout = { totalGames, inWindow, active: !!vis.state.brushBins };

    vis.updateVis();
  }

  updateVis() {
    const vis = this;
    const allShares = vis.series.flatMap(s => s.points.map(p => p.share));
    vis.y.domain([0, (d3.max(allShares) || 0.1) * 1.2]);

    vis.xAxisG.call(d3.axisBottom(vis.x));
    vis.yAxisG.call(d3.axisLeft(vis.y).ticks(5).tickFormat(d3.format(".0%")));

    const area = d3.area()
      .x(d => vis.x(d.move_bin)).y0(vis.height).y1(d => vis.y(d.share));
    const line = d3.line()
      .x(d => vis.x(d.move_bin)).y(d => vis.y(d.share));

    const areas = vis.areasG.selectAll(".fe-area").data(vis.series, d => d.band);
    areas.join(
      enter => enter.append("path").attr("class", "fe-area")
        .attr("fill", d => vis.bandColors[d.band]).attr("fill-opacity", 0.1).attr("stroke", "none")
        .attr("d", d => area(d.points)),
      update => update.attr("fill", d => vis.bandColors[d.band]).attr("d", d => area(d.points)),
      exit => exit.remove()
    );

    const lines = vis.linesG.selectAll(".fe-line").data(vis.series, d => d.band);
    lines.join(
      enter => enter.append("path").attr("class", "fe-line")
        .attr("fill", "none").attr("stroke-width", 2.5)
        .attr("stroke", d => vis.bandColors[d.band])
        .attr("d", d => line(d.points)),
      update => update.attr("stroke", d => vis.bandColors[d.band]).attr("d", d => line(d.points)),
      exit => exit.remove()
    );

    // dashed subset curve: same bands, same x-axis, filtered to games whose
    // first error also fell within the brushed clock window. Only exists
    // while a window is brushed, so it reads as "this appeared because you
    // brushed," not a second permanent series to decode.
    const windowSeries = vis.series.filter(s => s.windowPoints);
    const windowLines = vis.windowLinesG.selectAll(".fe-window-line").data(windowSeries, d => d.band);
    windowLines.join(
      enter => enter.append("path").attr("class", "fe-window-line")
        .attr("fill", "none").attr("stroke-width", 2).attr("stroke-dasharray", "5,4")
        .attr("stroke", d => vis.bandColors[d.band])
        .attr("d", d => line(d.windowPoints)),
      update => update.attr("stroke", d => vis.bandColors[d.band]).attr("d", d => line(d.windowPoints)),
      exit => exit.remove()
    );

    const flatWindowPoints = windowSeries.flatMap(s => s.windowPoints.map(p => ({ ...p, band: s.band })));
    const windowPointMarks = vis.windowPointsG.selectAll("circle").data(flatWindowPoints, d => d.band + "-" + d.move_bin);
    windowPointMarks.join(
      enter => enter.append("circle")
        .attr("r", 3.5)
        .attr("fill", "white")
        .attr("stroke", d => vis.bandColors[d.band]).attr("stroke-width", 2)
        .attr("cx", d => vis.x(d.move_bin)).attr("cy", d => vis.y(d.share))
        .on("mouseenter", (event, d) => vis.showWindowTooltip(event, d))
        .on("mouseleave", () => vis.tooltip.style("opacity", 0)),
      update => update.attr("cx", d => vis.x(d.move_bin)).attr("cy", d => vis.y(d.share)).attr("stroke", d => vis.bandColors[d.band]),
      exit => exit.remove()
    );

    const flatPoints = vis.series.flatMap(s => s.points.map(p => ({ ...p, band: s.band })));
    const points = vis.pointsG.selectAll("circle").data(flatPoints, d => d.band + "-" + d.move_bin);
    points.join(
      enter => enter.append("circle")
        .attr("r", 4)
        .attr("fill", d => vis.bandColors[d.band])
        .attr("stroke", "white").attr("stroke-width", 1)
        .attr("cx", d => vis.x(d.move_bin)).attr("cy", d => vis.y(d.share))
        .on("mouseenter", (event, d) => vis.showTooltip(event, d))
        .on("mouseleave", () => vis.tooltip.style("opacity", 0)),
      update => update.attr("cx", d => vis.x(d.move_bin)).attr("cy", d => vis.y(d.share)).attr("fill", d => vis.bandColors[d.band]),
      exit => exit.remove()
    );

    // median ticks: a short vertical dashed line from the axis up into the
    // plot, topped with a small triangle — one per selected band
    const tickX = d => {
      const binStart = vis.x(d.binLabel);
      const step = vis.x.step ? vis.x.step() / (d.slotCount + 1) : 0;
      return binStart + (step ? step * (d.slot + 1 - (d.slotCount + 1) / 2) : 0);
    };
    const triangle = d3.symbol().type(d3.symbolTriangle).size(42);

    const medianLines = vis.medianG.selectAll(".median-tick-line").data(vis.medianTicks, d => d.band);
    medianLines.join(
      enter => enter.append("line").attr("class", "median-tick-line")
        .attr("x1", tickX).attr("x2", tickX)
        .attr("y1", vis.height).attr("y2", -6)
        .attr("stroke", d => vis.bandColors[d.band]).attr("stroke-dasharray", "3,3").attr("stroke-width", 1.5),
      update => update.attr("x1", tickX).attr("x2", tickX).attr("stroke", d => vis.bandColors[d.band]),
      exit => exit.remove()
    );
    const medianMarks = vis.medianG.selectAll(".median-tick-mark").data(vis.medianTicks, d => d.band);
    medianMarks.join(
      enter => enter.append("path").attr("class", "median-tick-mark")
        .attr("d", triangle)
        .attr("transform", d => `translate(${tickX(d)},-10)`)
        .attr("fill", d => vis.bandColors[d.band])
        .style("cursor", "pointer")
        .on("mouseenter", (event, d) => vis.showMedianTooltip(event, d))
        .on("mouseleave", () => vis.tooltip.style("opacity", 0)),
      update => update.attr("transform", d => `translate(${tickX(d)},-10)`).attr("fill", d => vis.bandColors[d.band]),
      exit => exit.remove()
    );

    const dashedNote = vis.state.brushBins
      ? `<span class="median-legend-item">⋯⋯ dashed = same bands, filtered to the brushed clock window</span>`
      : "";
    vis.medianLegend.html(
      `<span class="median-legend-label">Median first disaster:</span>` +
      vis.medianTicks.map(d =>
        `<span class="median-legend-item"><span class="median-legend-dot" style="background:${vis.bandColors[d.band]}"></span>${d.band}: move ${d.median}</span>`
      ).join("") + dashedNote
    );

    const totalGames = d3.sum(vis.series, s => s.totalGames);
    const readoutEl = document.getElementById("first-error-n-readout");
    readoutEl.textContent = `n = ${totalGames.toLocaleString()} games with a disaster`;
    readoutEl.classList.toggle("small-sample", totalGames < 60);
    if (totalGames < 60) readoutEl.textContent += " (small sample)";

    vis.updateBrushReadout();
  }

  updateBrushReadout() {
    const vis = this;
    const el = document.getElementById("first-error-brush-readout");
    if (!vis.brushReadout.active) {
      el.textContent = "Brush the clock chart above to see what share of these first errors happened while that low on the clock.";
      return;
    }
    const { totalGames, inWindow } = vis.brushReadout;
    const pct = totalGames ? (inWindow / totalGames) * 100 : 0;
    const brushLabelEl = document.getElementById("brush-readout");
    const windowLabel = brushLabelEl ? brushLabelEl.textContent.replace("Clock window: ", "") : "the brushed window";
    el.textContent = `Of ${totalGames.toLocaleString()} games with a disaster, ${inWindow.toLocaleString()} (${pct.toFixed(1)}%) had their first one happen while down to ${windowLabel} of the clock. The dashed curve above traces just that subset.`;
  }

  showTooltip(event, d) {
    const vis = this;
    vis.tooltip
      .html(`<strong>${d.band}</strong><br>Move ${d.move_bin}: first disaster<br>${(d.share * 100).toFixed(1)}% of this band's disaster-prone games<br>n = ${d.games.toLocaleString()} games`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }

  showWindowTooltip(event, d) {
    const vis = this;
    const brushLabelEl = document.getElementById("brush-readout");
    const windowLabel = brushLabelEl ? brushLabelEl.textContent.replace("Clock window: ", "") : "the brushed window";
    vis.tooltip
      .html(`<strong>${d.band}</strong><br>Move ${d.move_bin}, down to ${windowLabel}<br>${(d.share * 100).toFixed(1)}% of this band's disaster-prone games<br>n = ${d.games.toLocaleString()} games`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }

  showMedianTooltip(event, d) {
    const vis = this;
    vis.tooltip
      .html(`<strong>${d.band}</strong><br>Median: move ${d.median}<br>Half of this band's disaster-prone games had their first one by here.`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }
}
