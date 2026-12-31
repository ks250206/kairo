const el = id => document.getElementById(id);
const slider = el('time');
let data;
let diff = false;

function draw() {
  const n = slider.valueAsNumber;
  const x = i => 58 + i*3.3;
  const y = v => diff ? 132 - v*7 : 242 - v*44;
  const traces = data.map(([,off,normal,tight,ref]) =>
    diff ? [(normal-ref)*1000,(tight-ref)*1000] : [normal,off]);
  const labels = diff ? ['既定値 − ngspice','高精度 − ngspice'] : ['拡散電荷あり','拡散電荷なし'];
  const ticks = diff ? [-15,-10,-5,0,5,10,15] : [0,1,2,3,4,5];
  const unit = diff ? 'mV' : 'V';
  let svg = '';
  for (const v of ticks) {
    svg += `<path d="M58 ${y(v)}H718" stroke="${v ? '#d6dfdb':'#90aba8'}"/>
      <text x="47" y="${y(v)+5}" text-anchor="end">${v}</text>`;
  }
  for (let i = 0; i <= 200; i += 25) {
    svg += `<path d="M${x(i)} 22V242" stroke="#d6dfdb"/>
      <text x="${x(i)}" y="268" text-anchor="middle">${2*i}</text>`;
  }
  svg += `<text x="2" y="15">${unit}</text><text x="758" y="268" text-anchor="end">ns</text>
    <path d="M${x(n)} 22V242" stroke="#455c60" stroke-dasharray="5 4"/>`;
  if (!diff) svg += '<path d="M58 132H718" stroke="#91aaa9" stroke-dasharray="3 4"/><text x="66" y="124">2.5 V</text>';
  for (const j of [1,0]) {
    const color = j ? '#c66a20' : '#007464';
    const points = traces.map((pair,i) => x(i)+','+y(pair[j])).join(' ');
    svg += `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="3"/>
      <circle cx="${x(n)}" cy="${y(traces[n][j])}" r="5" fill="${color}" stroke="white"/>`;
  }
  el('chart').innerHTML = svg;
  el('chart').setAttribute('aria-label',labels.join(' と ')+'、0〜400 ns');
  el('keys').innerHTML = labels.map(label => '<span>'+label+'</span>').join('');
  el('reading').textContent = (2*n)+' ns';
  const [,off,normal,,ref] = data[n];
  const metrics = diff ? [['既定の差',traces[n][0]],['高精度の差',traces[n][1]],['ngspice',ref]] :
    [['電荷あり',normal],['電荷なし',off],['ngspice',ref]];
  el('measurements').innerHTML = metrics.map(([label,value],i) =>
    `<div>${label}<strong>${value.toFixed(3)} ${i===2?'V':unit}</strong></div>`).join('');
  el('wave').setAttribute('aria-pressed',String(!diff));
  el('diff').setAttribute('aria-pressed',String(diff));
}
fetch('storage.csv').then(r => r.text()).then(text => {
  data = text.trim().split('\n').slice(1).map(line => line.split(',').map(Number));
  if (data.length !== 201) throw Error('Missing samples');
  slider.disabled = false;
  slider.oninput = draw;
  el('diff').onclick = () => { diff = true; draw(); };
  el('wave').onclick = () => { diff = false; draw(); };
  draw();
}).catch(() => { el('keys').textContent = '計算結果を読み込めませんでした。'; });
