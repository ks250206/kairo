"use strict";

const chart = document.querySelector("#chart");
const threshold = document.querySelector("#threshold");
const reading = document.querySelector("#reading");
const mobile = window.matchMedia("(max-width: 540px)");

// Use the first rising interval that brackets the requested voltage.
function crossing(rows, col, level) {
  const j = rows.findIndex(row => row[col] >= level);
  const a = rows[j - 1], b = rows[j];
  return a[0] + (b[0] - a[0]) * (level - a[col]) / (b[col] - a[col]);
}

function render(rows) {
  const bottom = mobile.matches ? 383 : 239;
  const top = mobile.matches ? 28 : 18;
  const x = time => 68 + 664 * time / 0.005;
  const y = voltage => bottom - (bottom - top - 9) * voltage;
  chart.setAttribute("viewBox", "0 0 760 " + (mobile.matches ? 449 : 288));
  let grid = "";
  for (let ms = 0; ms <= 5; ms++) {
    const px = x(ms / 1000);
    grid += `<path stroke="#dae4df" d="M${px} ${top}V${bottom}"/>
      <text x="${px}" y="${bottom + (mobile.matches ? 45 : 29)}" text-anchor="middle">${ms}</text>`;
  }
  for (const v of (mobile.matches ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1])) {
    grid += `<path stroke="#dae4df" d="M68 ${y(v)}H732"/>
      <text x="57" y="${y(v) + 6}" text-anchor="end">${v}</text>`;
  }
  const points = col => rows.map(row => x(row[0]) + "," + y(row[col])).join(" ");
  chart.innerHTML = grid + `
    <g id="window"></g>
    <polyline stroke="#007464" stroke-width="3" fill="none" points="${points(1)}"/>
    <polyline stroke="#c66a20" stroke-width="3" fill="none" points="${points(2)}"/>
    <g id="markers"></g>`;
  function measure() {
    const level = Number(threshold.value) / 100;
    const a = crossing(rows, 1, level), b = crossing(rows, 2, level);
    const left = x(a), right = x(b), height = y(level);
    reading.value = level.toFixed(2) + " V";
    threshold.setAttribute("aria-valuetext", reading.value);
    document.querySelector("#window").innerHTML =
      `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="#007464" opacity=".07"/>`;
    document.querySelector("#markers").innerHTML = `
      <path d="M68 ${height}H732 M${left} ${height}V${bottom} M${right} ${height}V${bottom}" stroke="#455c60" stroke-dasharray="5 5"/>
      <path d="M${left} ${height}H${right}" stroke="#162e31" stroke-width="2"/>
      <circle cx="${left}" cy="${height}" r="6" fill="#007464" stroke="white" stroke-width="2"/>
      <circle cx="${right}" cy="${height}" r="6" fill="#c66a20" stroke="white" stroke-width="2"/>`;
    document.querySelectorAll("#measurements strong").forEach((field, i) => {
      field.textContent = ([a, b, b - a][i] * 1e6).toFixed(2) + " µs";
    });
    document.querySelector("#command").textContent =
      `.meas tran delay trig v(in) val=${level.toFixed(2)} rise=1\n+ targ v(out) val=${level.toFixed(2)} rise=1`;
  }
  threshold.disabled = false;
  threshold.oninput = measure;
  document.querySelector("#reset").onclick = () => { threshold.value = 50; measure(); };
  measure();
}

fetch("gear.csv").then(response => {
  if (!response.ok) throw Error("CSV");
  return response.text();
}).then(csv => {
  const rows = csv.trim().split("\n").slice(1).map(line => line.split(",").map(Number));
  mobile.addEventListener("change", () => render(rows));
  render(rows);
}).catch(() => {
  reading.value = "波形を読み込めませんでした";
});
