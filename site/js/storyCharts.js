// Small static D3 charts for the hook (section 2) and the skill-by-band
// line chart (section 3). Both take already-aggregated data and just draw.
//
// Both bars in the hook chart are real rating bands, so they reuse the
// same band-color ramp every other chart on the page uses (not a one-off
// color pair) — the "in time trouble" bar gets a small flag glyph as a
// second, non-color cue for which one is which.

function drawHookChart(clockGroups, bandColors) {
  const el = document.getElementById("hook-chart");
  const width = 760, height = 230;
  const margin = { top: 20, right: 140, bottom: 30, left: 170 };

  const rows = [
    clockGroups.find(d => d.band === "1600-1799" && d.group === "le10"),
    clockGroups.find(d => d.band === "800-999" && d.group === "gt50"),
  ];
  const labels = {
    "1600-1799": "⚑ 1600-1799 · almost out of time",
    "800-999": "800-999 · clock barely touched",
  };
  const data = rows.map(d => ({
    band: d.band,
    label: labels[d.band],
    rate: d.blunder_rate,
    color: bandColors[d.band],
    moves: d.moves,
  }));

  const svg = d3.select(el).append("svg").attr("width", width).attr("height", height);
  const x = d3.scaleLinear().domain([0, Math.max(35, d3.max(data, d => d.rate) * 1.15)]).range([0, width - margin.left - margin.right]);
  const y = d3.scaleBand().domain(data.map(d => d.label)).range([0, height - margin.top - margin.bottom]).padding(0.4);

  const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

  const bars = g.selectAll(".bar")
    .data(data)
    .join("rect")
    .attr("y", d => y(d.label))
    .attr("height", y.bandwidth())
    .attr("x", 0)
    .attr("width", 0)
    .attr("fill", d => d.color)
    .attr("rx", 3);

  bars.transition().duration(700).delay((d, i) => i * 150).ease(d3.easeCubicOut)
    .attr("width", d => x(d.rate));

  g.selectAll(".bar-label")
    .data(data)
    .join("text")
    .attr("x", d => x(d.rate) + 8)
    .attr("y", d => y(d.label) + y.bandwidth() / 2)
    .attr("dy", "0.35em")
    .attr("class", "value-label")
    .style("opacity", 0)
    .text(d => `${d.rate.toFixed(1)}%`)
    .transition().delay((d, i) => i * 150 + 500).duration(300)
    .style("opacity", 1);

  g.selectAll(".cat-label")
    .data(data)
    .join("text")
    .attr("x", -10)
    .attr("y", d => y(d.label) + y.bandwidth() / 2)
    .attr("dy", "0.35em")
    .attr("text-anchor", "end")
    .attr("class", "point-label")
    .style("font-family", "var(--font-body)")
    .style("font-size", "13px")
    .style("fill", "var(--text)")
    .text(d => d.label);

  const diff = Math.abs(data[0].rate - data[1].rate);
  const close = diff <= 2.5;
  const hookText = close
    ? `A 1600-rated player down to their last 10% of the clock blunders about as often (${data[0].rate.toFixed(1)}%) as an 800-rated player with more than half their time left (${data[1].rate.toFixed(1)}%). Same board game, wildly different odds of surviving it.`
    : `A 1600-rated player down to their last 10% of the clock blunders at ${data[0].rate.toFixed(1)}%, compared with ${data[1].rate.toFixed(1)}% for an 800-rated player with more than half their time left. That's a gap of ${diff.toFixed(1)} points, closer than the full 800-point rating gap would suggest.`;
  document.getElementById("hook-text").textContent = hookText;
}

function drawSkillChart(blunderByBand, bandColors, bandOrder) {
  const el = document.getElementById("skill-chart");
  const width = 760, height = 320;
  const margin = { top: 20, right: 30, bottom: 50, left: 55 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const data = bandOrder.map(b => blunderByBand.find(d => d.band === b));

  const svg = d3.select(el).append("svg").attr("width", width).attr("height", height);
  const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

  const x = d3.scalePoint().domain(bandOrder).range([0, innerW]).padding(0.5);
  const y = d3.scaleLinear().domain([0, d3.max(data, d => d.blunder_rate) * 1.2]).range([innerH, 0]);

  g.append("g").attr("class", "axis").attr("transform", `translate(0,${innerH})`).call(d3.axisBottom(x));
  g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5).tickFormat(d => d + "%"));

  const area = d3.area()
    .x(d => x(d.band))
    .y0(innerH)
    .y1(d => y(d.blunder_rate));
  const areaPath = g.append("path").datum(data).attr("d", area).attr("fill", "#256ABF").attr("fill-opacity", 0).attr("stroke", "none");
  areaPath.transition().duration(600).attr("fill-opacity", 0.12);

  const line = d3.line().x(d => x(d.band)).y(d => y(d.blunder_rate));
  const linePath = g.append("path").datum(data).attr("d", line).attr("fill", "none").attr("stroke", "#256ABF").attr("stroke-width", 2.5);
  const totalLength = linePath.node().getTotalLength();
  linePath.attr("stroke-dasharray", `${totalLength} ${totalLength}`).attr("stroke-dashoffset", totalLength)
    .transition().duration(900).ease(d3.easeCubicInOut).attr("stroke-dashoffset", 0);

  g.selectAll(".pt").data(data).join("circle")
    .attr("cx", d => x(d.band)).attr("cy", d => y(d.blunder_rate)).attr("r", 0)
    .attr("fill", d => bandColors[d.band]).attr("stroke", "white").attr("stroke-width", 1.5)
    .transition().delay(900).duration(300)
    .attr("r", 5.5);

  g.selectAll(".pt-label").data(data).join("text")
    .attr("x", d => x(d.band)).attr("y", d => y(d.blunder_rate) - 12)
    .attr("text-anchor", "middle").attr("class", "point-label")
    .style("opacity", 0)
    .text(d => `${d.blunder_rate.toFixed(1)}%`)
    .transition().delay(1050).duration(300)
    .style("opacity", 1);

  g.append("text").attr("class", "axis-title")
    .attr("x", innerW / 2).attr("y", innerH + 40).attr("text-anchor", "middle")
    .text("Rating band (by mover's own rating)");
  g.append("text").attr("class", "axis-title")
    .attr("transform", `translate(-40,${innerH / 2}) rotate(-90)`).attr("text-anchor", "middle")
    .text("Blunder rate (%)");

  const lo = data[0], hi = data[data.length - 1];
  document.getElementById("skill-text").textContent =
    `Blunder rate falls steadily with rating, from ${lo.blunder_rate.toFixed(1)}% at ${lo.band} to ${hi.blunder_rate.toFixed(1)}% at ${hi.band}. ` +
    `That's the report card working exactly as advertised. For now.`;
}
