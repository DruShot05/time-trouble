// Popularity vs. performance scatter for openings.
// x = popularity share of all games (log scale, fixed across band views),
// y = White score % in the selected rating band. A dropdown swaps the
// band in place with a transition; hovering a point draws a small
// multi-band sparkline in the tooltip.

class OpeningsChart {
  constructor(parentId, rows, bandColors, bandOrder) {
    this.parentId = parentId;
    this.bandColors = bandColors;
    this.bandOrder = bandOrder;
    this.state = { view: "all" };
    this.crowned = null;

    const byOpening = new Map();
    rows.forEach(r => {
      if (!byOpening.has(r.opening)) {
        byOpening.set(r.opening, {
          opening: r.opening,
          eco: r.eco,
          games_overall: +r.games_overall,
          popularity: +r.popularity_share_overall,
          byBand: {},
        });
      }
      byOpening.get(r.opening).byBand[r.band] = { games: +r.games_in_band, score: +r.white_score_band };
    });
    this.openings = Array.from(byOpening.values());
    this.openings.forEach(o => {
      let gSum = 0, wSum = 0;
      bandOrder.forEach(b => {
        const e = o.byBand[b];
        if (e) { gSum += e.games; wSum += e.games * e.score; }
      });
      o.allBands = { games: gSum, score: gSum ? wSum / gSum : 50 };
    });

    this.initVis();
  }

  initVis() {
    const vis = this;
    vis.margin = { top: 20, right: 30, bottom: 50, left: 55 };
    vis.width = 1000 - vis.margin.left - vis.margin.right;
    vis.height = 440 - vis.margin.top - vis.margin.bottom;

    vis.svg = d3.select(`#${vis.parentId}`).append("svg")
      .attr("width", vis.width + vis.margin.left + vis.margin.right)
      .attr("height", vis.height + vis.margin.top + vis.margin.bottom);
    vis.g = vis.svg.append("g").attr("transform", `translate(${vis.margin.left},${vis.margin.top})`);

    vis.x = d3.scaleLog()
      .domain([d3.min(vis.openings, d => d.popularity) * 0.85, d3.max(vis.openings, d => d.popularity) * 1.15])
      .range([0, vis.width]);
    vis.y = d3.scaleLinear().domain([0, 100]).range([vis.height, 0]);
    vis.r = d3.scaleSqrt().range([4, 15]);

    vis.xAxisG = vis.g.append("g").attr("class", "axis").attr("transform", `translate(0,${vis.height})`);
    vis.yAxisG = vis.g.append("g").attr("class", "axis");

    vis.g.append("text").attr("class", "axis-title")
      .attr("x", vis.width / 2).attr("y", vis.height + 42).attr("text-anchor", "middle")
      .text("Popularity (share of all games, log scale)");
    vis.g.append("text").attr("class", "axis-title")
      .attr("transform", `translate(-42,${vis.height / 2}) rotate(-90)`).attr("text-anchor", "middle")
      .text("White score (%)");

    vis.g.append("line").attr("class", "ref-line")
      .attr("x1", 0).attr("x2", vis.width)
      .attr("y1", vis.y(50)).attr("y2", vis.y(50))
      .attr("stroke", "#9AA2AF").attr("stroke-dasharray", "4,3");
    vis.g.append("text").attr("class", "point-label")
      .attr("x", vis.width).attr("y", vis.y(50) - 6).attr("text-anchor", "end")
      .text("50%: even score");

    vis.pointsG = vis.g.append("g");
    vis.labelsG = vis.g.append("g");

    vis.tooltip = d3.select("body").select(".tooltip.openings-tt").empty()
      ? d3.select("body").append("div").attr("class", "tooltip openings-tt").style("opacity", 0)
      : d3.select("body").select(".tooltip.openings-tt");

    vis.updateCrownPanel();
    vis.wrangleData();
  }

  setView(view) { this.state.view = view; this.wrangleData(); }

  crownOpening(d) {
    this.crowned = d.opening;
    this.updateCrownPanel();
    this.updateVis();
  }

  updateCrownPanel() {
    const vis = this;
    const panel = document.getElementById("crown-panel");
    if (!vis.crowned) {
      panel.classList.add("empty");
      panel.textContent = "Click any point above to crown it. Your pick's stats will show up right here.";
      return;
    }
    const o = vis.openings.find(x => x.opening === vis.crowned);
    const score = o.allBands.score;
    const verdict = score >= 52 ? "living up to its reputation" : score <= 48 ? "quietly underperforming its reputation" : "playing it right down the middle";
    panel.classList.remove("empty");
    panel.innerHTML = `<span class="crown-panel-emoji" aria-hidden="true">&#128081;</span>` +
      `<span class="crown-panel-body"><strong>${o.opening}</strong>` +
      `ECO ${o.eco} &middot; ${score.toFixed(1)}% for White across all bands: ${verdict}.</span>`;
  }

  wrangleData() {
    const vis = this;
    const view = vis.state.view;
    vis.points = vis.openings.map(o => {
      const e = view === "all" ? o.allBands : o.byBand[view];
      return {
        opening: o.opening, eco: o.eco, popularity: o.popularity,
        games_overall: o.games_overall,
        games: e ? e.games : 0,
        score: e ? e.score : null,
        byBand: o.byBand,
      };
    }).filter(d => d.score != null);

    vis.r.domain([0, d3.max(vis.points, d => d.games) || 1]);
    vis.ranked = vis.points.slice().sort((a, b) => Math.abs(b.score - 50) - Math.abs(a.score - 50)).slice(0, 3);
    vis.totalGames = d3.sum(vis.points, d => d.games);

    vis.updateVis();
  }

  updateVis() {
    const vis = this;
    vis.xAxisG.call(d3.axisBottom(vis.x).ticks(6).tickFormat(d3.format(".1%")));
    vis.yAxisG.call(d3.axisLeft(vis.y).ticks(6).tickFormat(d => d + "%"));

    const t = vis.svg.transition().duration(500);
    const fillColor = vis.state.view === "all" ? "#256ABF" : vis.bandColors[vis.state.view];
    const ringColor = d => d.opening === vis.crowned ? "#F2952F" : "white";
    const ringWidth = d => d.opening === vis.crowned ? 3 : 1;

    const circles = vis.pointsG.selectAll("circle").data(vis.points, d => d.opening);
    circles.join(
      enter => enter.append("circle")
        .attr("cx", d => vis.x(d.popularity))
        .attr("cy", vis.height)
        .attr("r", 0)
        .attr("fill", fillColor)
        .attr("fill-opacity", 0.65)
        .attr("stroke", ringColor).attr("stroke-width", ringWidth)
        .style("cursor", "pointer")
        .on("mouseenter", (event, d) => vis.showTooltip(event, d))
        .on("mouseleave", () => vis.tooltip.style("opacity", 0))
        .on("click", (event, d) => vis.crownOpening(d))
        .call(enter => enter.transition(t).attr("cy", d => vis.y(d.score)).attr("r", d => vis.r(d.games))),
      update => update
        .attr("stroke", ringColor).attr("stroke-width", ringWidth)
        .call(update => update.transition(t)
          .attr("fill", fillColor)
          .attr("cx", d => vis.x(d.popularity)).attr("cy", d => vis.y(d.score)).attr("r", d => vis.r(d.games))),
      exit => exit.call(exit => exit.transition(t).attr("r", 0).remove())
    );

    const labels = vis.labelsG.selectAll("text").data(vis.ranked, d => d.opening);
    labels.join(
      enter => enter.append("text").attr("class", "point-label")
        .attr("x", d => vis.x(d.popularity) + vis.r(d.games) + 6)
        .attr("y", d => vis.y(d.score))
        .attr("dy", "0.32em")
        .text(d => d.opening.split(":")[0])
        .style("opacity", 0)
        .call(enter => enter.transition(t).style("opacity", 1)),
      update => update.call(update => update.transition(t)
        .attr("x", d => vis.x(d.popularity) + vis.r(d.games) + 6)
        .attr("y", d => vis.y(d.score))
        .text(d => d.opening.split(":")[0])),
      exit => exit.call(exit => exit.transition(t).style("opacity", 0).remove())
    );

    document.getElementById("openings-n-readout").textContent =
      `${vis.points.length} openings · n = ${vis.totalGames.toLocaleString()} games`;

    const over = vis.ranked.filter(d => d.score > 50);
    const under = vis.ranked.filter(d => d.score < 50);
    const viewLabel = vis.state.view === "all" ? "across all bands" : `at ${vis.state.view}`;
    let text = `Scores range from ${d3.min(vis.points, d => d.score).toFixed(1)}% to ${d3.max(vis.points, d => d.score).toFixed(1)}% ${viewLabel}.`;
    if (over.length) text += ` ${over[0].opening} over-performs its popularity at ${over[0].score.toFixed(1)}%.`;
    if (under.length) text += ` ${under[0].opening} under-performs at ${under[0].score.toFixed(1)}%.`;
    document.getElementById("openings-text").textContent = text;
  }

  showTooltip(event, d) {
    const vis = this;
    const sparkW = 150, sparkH = 44, pad = 6;
    const sx = d3.scalePoint().domain(vis.bandOrder).range([pad, sparkW - pad]);
    const sy = d3.scaleLinear().domain([0, 100]).range([sparkH - pad, pad]);
    const pts = vis.bandOrder.map(b => (d.byBand[b] ? { band: b, score: d.byBand[b].score } : null)).filter(Boolean);
    const linePath = d3.line().x(p => sx(p.band)).y(p => sy(p.score))(pts);
    const dots = pts.map(p => `<circle cx="${sx(p.band)}" cy="${sy(p.score)}" r="2.5" fill="${vis.bandColors[p.band]}"></circle>`).join("");
    const refY = sy(50);
    const spark = `<svg width="${sparkW}" height="${sparkH}">
      <line x1="0" y1="${refY}" x2="${sparkW}" y2="${refY}" stroke="#9AA2AF" stroke-dasharray="2,2"></line>
      <path d="${linePath}" fill="none" stroke="#2A7FA5" stroke-width="1.5"></path>${dots}
    </svg>`;
    vis.tooltip
      .html(`<strong>${d.opening}</strong><br>ECO ${d.eco} · popularity ${(d.popularity * 100).toFixed(2)}%<br>n = ${d.games_overall.toLocaleString()} games overall<br>${spark}`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }
}
