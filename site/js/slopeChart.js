// Message-section slope chart: connects each band's blunder rate at
// ">50% of clock left" to its rate at "<=X% of clock left", X set by a
// slider. Both sides are aggregated live from blunder_by_clock.csv's
// 10%-wide clock bins, the same file the clock chart above uses.

class SlopeChart {
  constructor(parentId, blunderByClock, bandColors, bandOrder) {
    this.parentId = parentId;
    this.data = blunderByClock;
    this.bandColors = bandColors;
    this.bandOrder = bandOrder;
    this.state = { threshold: 10 };
    this.prevCrosses = new Map();
    this.initVis();
  }

  aggregate(band, bins) {
    const rows = this.data.filter(d => d.band === band && bins.includes(+d.clock_bin));
    const moves = d3.sum(rows, d => +d.moves);
    const blunders = d3.sum(rows, d => +d.blunders);
    return { moves, blunders, rate: moves ? (blunders / moves) * 100 : 0 };
  }

  initVis() {
    const vis = this;
    vis.margin = { top: 20, right: 30, bottom: 40, left: 55 };
    vis.width = 760 - vis.margin.left - vis.margin.right;
    vis.height = 320 - vis.margin.top - vis.margin.bottom;

    vis.svg = d3.select(`#${vis.parentId}`).append("svg")
      .attr("width", vis.width + vis.margin.left + vis.margin.right)
      .attr("height", vis.height + vis.margin.top + vis.margin.bottom);
    vis.g = vis.svg.append("g").attr("transform", `translate(${vis.margin.left},${vis.margin.top})`);

    vis.x = d3.scalePoint().domain(["gt50", "le"]).range([0, vis.width]).padding(0.6);
    vis.y = d3.scaleLinear().range([vis.height, 0]);

    vis.xAxisG = vis.g.append("g").attr("class", "axis").attr("transform", `translate(0,${vis.height})`);
    vis.yAxisG = vis.g.append("g").attr("class", "axis");
    vis.g.append("text").attr("class", "axis-title")
      .attr("transform", `translate(-42,${vis.height / 2}) rotate(-90)`).attr("text-anchor", "middle")
      .text("Blunder rate (%)");

    vis.refLineG = vis.g.append("g");
    vis.linesG = vis.g.append("g");
    vis.pointsG = vis.g.append("g");

    vis.legend = d3.select("#slope-legend");

    vis.tooltip = d3.select("body").select(".tooltip.slope-tt").empty()
      ? d3.select("body").append("div").attr("class", "tooltip slope-tt").style("opacity", 0)
      : d3.select("body").select(".tooltip.slope-tt");

    d3.select("#slope-threshold").on("input", function () { vis.setThreshold(+this.value); });

    vis.wrangleData();
  }

  setThreshold(t) {
    this.state.threshold = t;
    document.getElementById("slope-threshold-label").textContent = `≤${t}% of clock left`;
    this.wrangleData();
  }

  wrangleData() {
    const vis = this;
    const leBins = d3.range(0, vis.state.threshold / 10);
    const gt50Bins = [5, 6, 7, 8, 9];

    vis.series = vis.bandOrder.map(band => ({
      band,
      gt50: vis.aggregate(band, gt50Bins),
      le: vis.aggregate(band, leBins),
    }));

    vis.refRate = vis.series.find(s => s.band === vis.bandOrder[0]).gt50.rate;
    vis.updateVis();
  }

  updateVis() {
    const vis = this;
    const allRates = vis.series.flatMap(s => [s.gt50.rate, s.le.rate]);
    vis.y.domain([0, d3.max(allRates) * 1.15]);

    vis.xAxisG.call(d3.axisBottom(vis.x).tickFormat(d => d === "gt50" ? ">50% clock left" : `≤${vis.state.threshold}% clock left`));
    vis.yAxisG.call(d3.axisLeft(vis.y).ticks(5).tickFormat(d => d + "%"));

    const t = vis.svg.transition().duration(400);

    const refData = [vis.refRate];
    const refLine = vis.refLineG.selectAll("line").data(refData);
    refLine.join(
      enter => enter.append("line")
        .attr("x1", 0).attr("x2", vis.width)
        .attr("y1", d => vis.y(d)).attr("y2", d => vis.y(d))
        .attr("stroke", "#9AA2AF").attr("stroke-dasharray", "4,3"),
      update => update.call(u => u.transition(t).attr("y1", d => vis.y(d)).attr("y2", d => vis.y(d)))
    );
    const refLabel = vis.refLineG.selectAll("text").data(refData);
    refLabel.join(
      enter => enter.append("text").attr("class", "point-label")
        .attr("x", vis.width).attr("y", d => vis.y(d) - 6).attr("text-anchor", "end")
        .text(d => `${vis.bandOrder[0]} baseline: ${d.toFixed(1)}%`),
      update => update
        .text(d => `${vis.bandOrder[0]} baseline: ${d.toFixed(1)}%`)
        .call(update => update.transition(t).attr("y", d => vis.y(d) - 6))
    );

    const lineGen = d3.line().x(d => vis.x(d.key)).y(d => vis.y(d.rate));
    const lineData = vis.series.map(s => ({
      band: s.band,
      crosses: s.band !== vis.bandOrder[0] && s.le.rate >= vis.refRate,
      points: [{ key: "gt50", rate: s.gt50.rate }, { key: "le", rate: s.le.rate }],
    }));

    const lines = vis.linesG.selectAll(".band-line").data(lineData, d => d.band);
    lines.join(
      enter => enter.append("path").attr("class", "band-line")
        .attr("fill", "none")
        .attr("stroke", d => vis.bandColors[d.band])
        .attr("stroke-width", d => d.crosses ? 3.5 : 2)
        .attr("d", d => lineGen(d.points)),
      update => update.call(u => u.transition(t)
        .attr("stroke-width", d => d.crosses ? 3.5 : 2)
        .attr("d", d => lineGen(d.points)))
    );

    const flat = lineData.flatMap(d => d.points.map(p => ({ ...p, band: d.band, crosses: d.crosses })));
    const points = vis.pointsG.selectAll("circle").data(flat, d => d.band + d.key);
    points.join(
      enter => enter.append("circle")
        .attr("r", 5)
        .attr("fill", d => vis.bandColors[d.band])
        .attr("stroke", "white").attr("stroke-width", 1.5)
        .attr("cx", d => vis.x(d.key)).attr("cy", d => vis.y(d.rate))
        .on("mouseenter", (event, d) => vis.showTooltip(event, d))
        .on("mouseleave", () => vis.tooltip.style("opacity", 0)),
      update => update.call(u => u.transition(t).attr("cx", d => vis.x(d.key)).attr("cy", d => vis.y(d.rate)))
    );

    // band key lives above the chart, since rates at the "le" column can
    // sit close enough together that labels right on the chart would collide.
    // A band that just crossed the baseline (and wasn't crossing a moment
    // ago) gets a one-shot "flag falls" pulse — the climax chart's one
    // bit of theater, earned by the central chess idiom this whole story
    // is named after.
    const legendHtml = d => {
      const flag = d.crosses ? ` <span class="flag-fall">⚑ Flag falls</span>` : "";
      return `<span class="chart-legend-dot" style="background:${vis.bandColors[d.band]}"></span>${d.band}${flag}`;
    };
    vis.legend.selectAll(".chart-legend-item").data(lineData, d => d.band).join(
      enter => enter.append("span").attr("class", "chart-legend-item")
        .classed("crosses", d => d.crosses)
        .classed("just-crossed", d => d.crosses && !vis.prevCrosses.get(d.band))
        .html(legendHtml),
      update => update
        .classed("crosses", d => d.crosses)
        .classed("just-crossed", d => d.crosses && !vis.prevCrosses.get(d.band))
        .html(legendHtml)
    );
    lineData.forEach(d => vis.prevCrosses.set(d.band, d.crosses));
    vis.legend.selectAll(".chart-legend-item.just-crossed")
      .transition().delay(900).on("end", function () { d3.select(this).classed("just-crossed", false); });

    const totalMoves = d3.sum(vis.series, s => s.gt50.moves + s.le.moves);
    document.getElementById("slope-n-readout").textContent = `n = ${totalMoves.toLocaleString()} moves across both windows`;

    const crossers = lineData.filter(d => d.crosses);
    document.getElementById("slope-text").textContent = crossers.length
      ? `At ≤${vis.state.threshold}% of the clock, ${crossers.map(d => d.band).join(", ")} blunder at or above the ${vis.bandOrder[0]} baseline rate of ${vis.refRate.toFixed(1)}%: time pressure erases their rating edge.`
      : `At ≤${vis.state.threshold}% of the clock, every band above ${vis.bandOrder[0]} still blunders less often than the ${vis.bandOrder[0]} baseline rate of ${vis.refRate.toFixed(1)}%.`;
  }

  showTooltip(event, d) {
    const vis = this;
    vis.tooltip
      .html(`<strong>${d.band}</strong><br>${d.key === "gt50" ? ">50% clock left" : `≤${vis.state.threshold}% clock left`}<br>Rate: ${d.rate.toFixed(1)}%`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }
}
