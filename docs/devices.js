const el = id => document.getElementById(id);
const input = el('input');
const x = v => 64 + 200*v;
const y = v => 253 - 70*v;
function plot(rows) {
  let grid = '';
  for (const value of [0,0.55,1.10,1.65,2.20,2.75,3.30]) {
    grid += `<path d="M64 ${y(value)}H724 M${x(value)} 22V253" stroke="#d6dfdb"/>
      <text x="54" y="${y(value)+5}" text-anchor="end">${value.toFixed(2)}</text>
      <text x="${x(value)}" y="280" text-anchor="middle">${value.toFixed(2)}</text>`;
  }
  const colors = ['#007464','#c66a20'];
  grid += '<text x="5" y="14">V</text><text x="756" y="280" text-anchor="end">V</text>';
  for (const [j,color] of colors.entries()) {
    const points = rows.map(row => x(row[0])+','+y(row[4-j])).join(' ');
    grid += `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="3"/>`;
  }
  function update() {
    const [vin,,,mid,out] = rows[input.valueAsNumber];
    let marker = `<path d="M${x(vin)} 22V253" stroke="#455c60" stroke-dasharray="5 4"/>`;
    for (const [j,v] of [out,mid].entries()) {
      marker += `<circle cx="${x(vin)}" cy="${y(v)}" r="${7-2*j}" fill="${colors[j]}" stroke="white"/>`;
    }
    el('chart').innerHTML = grid+marker;
    el('reading').textContent = vin.toFixed(2)+' V';
    el('measurements').innerHTML = [vin,mid,out].map((v,j) =>
      `<div>${['入力','1 段目','2 段目'][j]}<strong>${Math.max(0,v).toFixed(3)} V</strong></div>`).join('');
  }
  input.oninput = update;
  input.disabled = false;
  update();
}
fetch('cmos.csv').then(response => response.text()).then(text => {
  const rows = text.trim().split('\n').slice(1).map(line => line.split(',').map(Number));
  if (rows.length !== 67) throw Error('Missing samples');
  plot(rows);
}).catch(() => { el('keys').textContent = '計算結果を読み込めませんでした。'; });
