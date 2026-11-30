// Functional Viz 2 / novel view: an 8x8 board where destination-square
// share of events (captures / blunders / severe errors) is drawn as a
// red overlay. Linked to the shared band chips and the clock chart's
// brush; also has its own layer, phase, and small-multiples toggles.

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = [1, 2, 3, 4, 5, 6, 7, 8];
const ALL_SQUARES = FILES.flatMap(f => RANKS.map(r => `${f}${r}`));

class BoardHeatmap {
  constructor(parentId, data, dispatcher, bandColors, bandOrder) {
    this.parentId = parentId;
    this.data = data; // rows of squares.csv (band, clock_bin, phase, square, moves, captures, blunders, severe)
    this.dispatcher = dispatcher;
    this.bandColors = bandColors;
    this.bandOrder = bandOrder;
    this.state = {
      bands: new Set(bandOrder),
      brushBins: null,
      layer: "blunders",
      phase: "all",
      smallMultiples: false,
    };
    this.sq = 42; // px per square
    this.initVis();
  }

  initVis() {
    const vis = this;
    vis.root = d3.select(`#${vis.parentId}`);
    vis.tooltip = d3.select("body").select(".tooltip.board-tt").empty()
      ? d3.select("body").append("div").attr("class", "tooltip board-tt").style("opacity", 0)
      : d3.select("body").select(".tooltip.board-tt");
    vis.wrangleData();
  }

  // Ground truth for the "guess the hotspot" game: always every band, every
  // phase, every clock bin, field fixed to blunders — independent of
  // whatever the layer/phase toggles are currently set to, since the game's
  // promise ("where blunders cluster most") shouldn't shift under a guesser
  // just because they fiddle with a toggle before or after guessing.
  getCanonicalBlunderRanking() {
    const vis = this;
    const bySquare = new Map(ALL_SQUARES.map(s => [s, 0]));
    let total = 0;
    vis.data.forEach(r => {
      const v = +r.blunders;
      bySquare.set(r.square, (bySquare.get(r.square) || 0) + v);
      total += v;
    });
    return ALL_SQUARES.map(s => ({ square: s, count: bySquare.get(s), share: total ? bySquare.get(s) / total : 0 }))
      .sort((a, b) => b.count - a.count);
  }

  setBands(bands) { this.state.bands = bands; this.wrangleData(); }
  setBrushBins(bins) { this.state.brushBins = bins; this.wrangleData(); }
  setLayer(layer) { this.state.layer = layer; this.wrangleData(); }
  setPhase(phase) { this.state.phase = phase; this.wrangleData(); }
  setSmallMultiples(on) { this.state.smallMultiples = on; this.wrangleData(); }

  filteredRows(band) {
    const vis = this;
    return vis.data.filter(d => {
      if (band && d.band !== band) return false;
      if (!band && !vis.state.bands.has(d.band)) return false;
      if (vis.state.brushBins && (d.clock_bin < vis.state.brushBins[0] || d.clock_bin > vis.state.brushBins[1])) return false;
      if (vis.state.phase !== "all" && d.phase !== vis.state.phase) return false;
      return true;
    });
  }

  aggregateBySquare(rows) {
    const vis = this;
    const field = vis.state.layer; // "captures" | "blunders" | "severe"
    const bySquare = new Map(ALL_SQUARES.map(s => [s, 0]));
    let total = 0;
    rows.forEach(r => {
      const v = +r[field];
      bySquare.set(r.square, (bySquare.get(r.square) || 0) + v);
      total += v;
    });
    return { bySquare, total };
  }

  wrangleData() {
    const vis = this;
    const bands = Array.from(vis.state.bands);

    if (vis.state.smallMultiples) {
      vis.boards = bands.map(band => {
        const { bySquare, total } = vis.aggregateBySquare(vis.filteredRows(band));
        return { band, bySquare, total };
      });
    } else {
      const { bySquare, total } = vis.aggregateBySquare(vis.filteredRows(null));
      vis.boards = [{ band: null, bySquare, total }];
    }

    vis.maxShare = d3.max(vis.boards.flatMap(b => ALL_SQUARES.map(s => b.total ? b.bySquare.get(s) / b.total : 0)))  || 0.0001;

    // rate relative to same square at all clock values (ignore current brush), same band(s)/phase/layer
    const unbrushed = vis.state.smallMultiples
      ? null
      : vis.aggregateBySquare(vis.data.filter(d => {
          if (!vis.state.bands.has(d.band)) return false;
          if (vis.state.phase !== "all" && d.phase !== vis.state.phase) return false;
          return true;
        }));
    vis.unbrushedTotals = unbrushed;

    vis.totalEvents = vis.boards.reduce((s, b) => s + b.total, 0);

    vis.updateVis();
  }

  updateVis() {
    const vis = this;
    vis.root.selectAll("*").remove();

    const labelPad = 18;
    const boardPx = vis.sq * 8;
    const gap = 36;
    const svgW = vis.boards.length * boardPx + (vis.boards.length - 1) * gap + labelPad * 2;
    const svgH = boardPx + labelPad * 2 + (vis.state.smallMultiples ? 22 : 0);

    const svg = vis.root.append("svg").attr("width", svgW).attr("height", svgH);
    const colorScale = d3.scaleLinear().domain([0, vis.maxShare]).range([0, 0.85]);

    vis.boards.forEach((board, bi) => {
      const offsetX = labelPad + bi * (boardPx + gap);
      const g = svg.append("g").attr("transform", `translate(${offsetX},${labelPad})`);

      if (vis.state.smallMultiples) {
        g.append("text")
          .attr("x", boardPx / 2).attr("y", -4).attr("text-anchor", "middle")
          .attr("class", "point-label").style("font-weight", 600)
          .style("fill", vis.bandColors[board.band])
          .text(board.band);
      }

      FILES.forEach((file, fi) => {
        RANKS.forEach((rank, ri) => {
          const square = `${file}${rank}`;
          const x = fi * vis.sq;
          const y = (8 - rank) * vis.sq; // White at bottom: rank 1 -> largest y
          const isLight = (fi + rank) % 2 === 0;
          g.append("rect")
            .attr("x", x).attr("y", y).attr("width", vis.sq).attr("height", vis.sq)
            .attr("class", isLight ? "board-square-light" : "board-square-dark");

          const count = board.bySquare.get(square) || 0;
          const share = board.total ? count / board.total : 0;
          if (share > 0) {
            g.append("rect")
              .attr("x", x).attr("y", y).attr("width", vis.sq).attr("height", vis.sq)
              .attr("class", "board-overlay")
              .attr("fill-opacity", colorScale(share))
              .style("pointer-events", "all")
              .on("mouseenter", (event) => vis.showTooltip(event, square, count, share, board))
              .on("mouseleave", () => vis.tooltip.style("opacity", 0));
          } else {
            g.append("rect")
              .attr("x", x).attr("y", y).attr("width", vis.sq).attr("height", vis.sq)
              .attr("fill", "transparent")
              .style("pointer-events", "all")
              .on("mouseenter", (event) => vis.showTooltip(event, square, count, share, board))
              .on("mouseleave", () => vis.tooltip.style("opacity", 0));
          }
        });
      });

      FILES.forEach((file, fi) => {
        g.append("text").attr("class", "board-label")
          .attr("x", fi * vis.sq + vis.sq / 2).attr("y", boardPx + 14).attr("text-anchor", "middle")
          .text(file);
      });
      RANKS.forEach((rank, ri) => {
        g.append("text").attr("class", "board-label")
          .attr("x", -10).attr("y", (8 - rank) * vis.sq + vis.sq / 2).attr("dy", "0.35em").attr("text-anchor", "end")
          .text(rank);
      });
    });

    vis.updateSideInfo();
  }

  updateSideInfo() {
    const vis = this;
    // combined totals across displayed boards for top-3 + legend
    const combined = new Map(ALL_SQUARES.map(s => [s, 0]));
    let total = 0;
    vis.boards.forEach(b => {
      ALL_SQUARES.forEach(s => combined.set(s, combined.get(s) + (b.bySquare.get(s) || 0)));
      total += b.total;
    });

    const ranked = ALL_SQUARES.map(s => ({ square: s, count: combined.get(s), share: total ? combined.get(s) / total : 0 }))
      .sort((a, b) => b.count - a.count).slice(0, 3);

    const listEl = document.getElementById("top-squares-list");
    listEl.innerHTML = "";
    ranked.forEach(r => {
      const li = document.createElement("li");
      li.textContent = `${r.square}: ${(r.share * 100).toFixed(1)}% (n=${r.count.toLocaleString()})`;
      listEl.appendChild(li);
    });

    const legendEl = document.getElementById("legend-scale");
    const maxPct = (vis.maxShare * 100).toFixed(1);
    legendEl.innerHTML = `
      <span class="legend-swatch" style="background: var(--red); opacity:0;"></span><span>0%</span>
      <span class="legend-swatch" style="background: var(--red); opacity:0.3;"></span>
      <span class="legend-swatch" style="background: var(--red); opacity:0.6;"></span>
      <span class="legend-swatch" style="background: var(--red); opacity:0.85;"></span><span>${maxPct}%</span>
    `;

    const layerLabel = vis.state.layer === "captures" ? "captures" : vis.state.layer === "severe" ? "disasters" : "blunders";

    const readoutEl = document.getElementById("board-n-readout");
    readoutEl.textContent = `n = ${total.toLocaleString()} ${layerLabel}`;
    readoutEl.classList.toggle("small-sample", total < 500);
    if (total < 500) readoutEl.textContent += " (small sample)";

    const takeawayEl = document.getElementById("board-text");
    if (total && ranked[0] && ranked[0].count > 0) {
      const top = ranked[0];
      const others = ranked.slice(1).filter(r => r.count > 0).map(r => r.square);
      const top3Share = ranked.reduce((s, r) => s + r.share, 0);
      const phraseOthers = others.length ? ` Together with ${others.join(" and ")}, the top three squares take ${(top3Share * 100).toFixed(1)}% of the total.` : "";
      takeawayEl.textContent = `${top.square} alone accounts for ${(top.share * 100).toFixed(1)}% of ${layerLabel}${vis.state.phase !== "all" ? " in the " + vis.state.phase : ""}.${phraseOthers}` +
        (vis.state.brushBins ? " That's with the clock brushed to the window above, where squares can reshuffle once players are that low on time." : "");
    } else {
      takeawayEl.textContent = `No ${layerLabel} recorded for the current selection.`;
    }
  }

  showTooltip(event, square, count, share, board) {
    const vis = this;
    let ratioText = "";
    if (vis.unbrushedTotals && vis.unbrushedTotals.total) {
      const allShare = vis.unbrushedTotals.bySquare.get(square) / vis.unbrushedTotals.total;
      if (allShare > 0) {
        const ratio = share / allShare;
        ratioText = `<br>${ratio.toFixed(1)}&times; ${ratio >= 1 ? "more" : "less"} often than across all clock values`;
      }
    }
    vis.tooltip
      .html(`<strong>${square}</strong>${board.band ? " · " + board.band : ""}<br>Share: ${(share * 100).toFixed(1)}%<br>n = ${count.toLocaleString()}${ratioText}`)
      .style("left", (event.pageX + 12) + "px")
      .style("top", (event.pageY - 10) + "px")
      .style("opacity", 1);
  }
}
