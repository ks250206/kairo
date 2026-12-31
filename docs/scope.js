const el = id => document.getElementById(id);
const time = el('time');
let difference = false;
let samples;
function draw() {
  const index = time.valueAsNumber;
  const labels = difference ? ['既定値 − ngspice', '高精度 − ngspice'] : ['出力 V(out)', '入力 V(in)'];
  const x = i => 58 + i * 1.65;
  const y = v => 127 - v * 17;
  const series = samples.map(([, vin, ref, normal, tight]) =>
    difference ? [(normal-ref)*1000, (tight-ref)*1000] : [normal, vin]);
  let svg = '';
  for (let n = -6; n <= 6; n += 2) {
    svg += `<path d="M58 ${y(n)}H718" stroke="${n ? '#dce6e4' : '#90aba8'}"/>
      <text x="45" y="${y(n)+5}" text-anchor="end">${n}</text>`;
  }
  for (let i = 0; i <= 400; i += 50) {
    svg += `<path d="M${x(i)} 25V229" stroke="#dce6e4"/>
      <text x="${x(i)}" y="254" text-anchor="middle">${i/10}</text>`;
  }
  svg += `<text x="12" y="17">${difference?'mV':'V'}</text><text x="760" y="254" text-anchor="end">ms</text>
    <path d="M${x(index)} 25V229" stroke="#829595" stroke-dasharray="4 4"/>`;
  for (const j of [1,0]) {
    const color = j ? '#c66a20' : '#007464';
    const points = series.map((v,i) => x(i)+','+y(v[j])).join(' ');
    svg += `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.5"/>
      <circle cx="${x(index)}" cy="${y(series[index][j])}" r="5" fill="${color}" stroke="white"/>`;
  }
  el('chart').innerHTML = svg;
  el('chart').setAttribute('aria-label',labels.join(' と ')+'、0〜40 ms');
  el('keys').innerHTML = labels.map(label => '<span>'+label+'</span>').join('');
  el('reading').textContent = (index/10).toFixed(1)+' ms';
  const [,vin,ref,normal,tight] = samples[index];
  const readouts = difference
    ? [['既定の差',series[index][0]],['高精度の差',series[index][1]],['参照電圧',ref]]
    : [['入力',vin],['出力',normal],['高精度出力',tight]];
  el('measurements').innerHTML = readouts.map(([label,value],i) =>
    `<div>${label}<strong>${value.toFixed(3)} ${difference && i<2?'mV':'V'}</strong></div>`).join('');
  el('wave').setAttribute('aria-pressed',String(!difference));
  el('diff').setAttribute('aria-pressed',String(difference));
}
fetch('rectifier.csv').then(response => response.text()).then(text => {
  samples = text.trim().split('\n').slice(1).map(line => line.split(',').map(Number));
  if (samples.length !== 401) throw Error('Missing samples');
  time.disabled = false;
  time.oninput = draw;
  el('diff').onclick = () => { difference = true; draw(); };
  el('wave').onclick = () => { difference = false; draw(); };
  draw();
}).catch(() => { el('keys').textContent = '比較データを読み込めませんでした。'; });
