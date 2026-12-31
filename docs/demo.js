const get = id => document.getElementById(id);
const template = get('charge').textContent;
const fmt = x => Number(x.toPrecision(4)).toString();
function render() {
  const r = get('r').valueAsNumber * 100;
  const c = get('c').valueAsNumber / 10;
  const n = get('n').valueAsNumber;
  const tau = r * c / 1000; // ms
  const dt = tau / n;
  get('rv').textContent = r / 1000 + ' kΩ';
  get('cv').textContent = c + ' µF';
  get('nv').textContent = n;
  get('tau').textContent = fmt(tau) + ' ms';
  get('dt').textContent = dt >= 1 ? fmt(dt) + ' ms' : fmt(dt * 1000) + ' µs';
  get('charge').textContent = template.replace('1000.0', r + '.0')
    .replace('1e-6', c + 'e-6')
    .replace('0.00005', Number((dt / 1000).toPrecision(12)).toString())
    .replace('1..=100', '1..=' + 5 * n);

  const x = t => 40 + 96 * t;
  const y = v => 204 - 36 * v;
  let grid = '';
  for (let j = 0; j <= 5; j++) {
    grid += `<path stroke="#e0e8e5" d="M40 ${y(j)}H520 M${x(j)} 24V204"/>
      <text x="26" y="${y(j)+5}" text-anchor="end">${j}</text>
      <text x="${x(j)}" y="227" text-anchor="middle">${fmt(tau*j)}</text>`;
  }
  // Keep the original 1 ms response on the same physical time axis.
  get('reference').hidden = Math.abs(tau - 1) < 1e-10;
  if (!get('reference').hidden) {
    let baseline = 'M40 204';
    for (let i = 1; i <= 250; i++) {
      const t = 5 * (i / 250) ** 2;
      baseline += 'L' + x(t) + ' ' + y(5 * (1 - Math.exp(-t * tau)));
    }
    grid += `<path fill="none" stroke="#899b9d" stroke-width="2" d="${baseline}"/>`;
  }
  let exact = 'M40 204', approx = 'M40 204', v = 0, sample;
  for (let i = 1; i <= 250; i++) {
    const t = i / 50;
    exact += 'L' + x(t) + ' ' + y(5 * (1 - Math.exp(-t)));
  }
  for (let i = 1; i <= 5*n; i++) {
    v = (n*v + 5)/(n+1);
    approx += 'L' + x(i/n) + ' ' + y(v);
    if (i === n) sample = v;
  }
  get('v').textContent = sample.toFixed(3) + ' V';
  get('plot').innerHTML = `${grid}<text x="17" y="13">V</text><text x="558" y="227" text-anchor="end">ms</text>
    <path fill="none" stroke="#007464" stroke-width="3" d="${approx}"/>
    <path fill="none" stroke="#c66a20" stroke-width="2" stroke-dasharray="6 5" d="${exact}"/>
    <path stroke="#007464" stroke-dasharray="4 4" d="M136 204V${y(sample)}"/>
    <circle cx="136" cy="${y(sample)}" r="5" fill="#007464" stroke="white" stroke-width="1.5"/>
    <text x="145" y="${y(sample)+18}" fill="#007464">τ</text>`;
}
for (const input of document.querySelectorAll('input')) input.addEventListener('input', render);
get('reset').onclick = () => {
  for (const input of document.querySelectorAll('input')) input.value = input.defaultValue;
  render();
};
render();
