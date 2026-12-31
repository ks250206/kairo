const $ = id => document.getElementById(id);
const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const defaults = {R:'1k', C:'1u', L:'1m', V:'5', I:'1m', D:'diode', G:'0'};
const signs = {
  R:'M-60 0H-34L-27 -12L-14 12L0 -12L14 12L27 -12L34 0H60',
  C:'M-60 0H-7M-7 -22V22M7 -22V22M7 0H60',
  L:'M-60 0H-32a8 11 0 0 1 16 0a8 11 0 0 1 16 0a8 11 0 0 1 16 0a8 11 0 0 1 16 0H60',
  D:'M-60 0H-15V-18L15 0L-15 18V0M15 -18V18M15 0H60',
  V:'M-60 0H-24M24 0H60M-15 0H-5M-10 -5V5M10 -5V5',
  I:'M-60 0H-24M24 0H60M-12 0H12L4 -8M12 0L4 8',
  G:'M0 0V12M-18 12H18M-11 19H11M-5 26H5'
};
let parts, wires, selected, start, drag, past = [], mode = 'diagram', worker, timer, csv, result;
const part = (id,x,y,angle,value) => ({id,x,y,angle,value});
function example(which) {
  parts = [part('V1',130,168,90,'5'),part('R1',300,108,0,'1k'),
    part('C1',470,168,90,'1u'),part('G1',300,264,0,'0')];
  if (which==='divider') parts[2] = part('R2',470,168,90,'2k');
  if (which==='rc') parts[0].value = 'PULSE(0 5 100u 20u 20u 6m 10m)';
  if (['noise','filter'].includes(which)) parts[0].value = 'AC 1';
  const last = parts[2].id;
  wires = [['V1:0','R1:0'],['R1:1',last+':0'],['V1:1','G1:0'],[last+':1','G1:0']];
  $('analysis').value = {rc:'.tran 25u 5m',divider:'.op',filter:'.ac dec 24 1 100k',noise:'.noise V(out) V1 dec 20 1 100k'}[which] || '.op';
  selected='R1'; start=null; past=[];
  tab('diagram');
  if (which==='four') {
    tab('code');
    $('deck').value='B1 out 0 V={sin(2*pi*1k*time)+0.05*sin(2*pi*2k*time)}\nR1 out 0 1k\n.tran 15.625u 1m\n.four 1k v(out)\n.end';
  }
}
const active = () => parts.find(p => p.id===selected);
const ports = p => p.id[0]==='G' ? [p.id+':0'] : [p.id+':0',p.id+':1'];
function pin(key) {
  const [id,i] = key.split(':');
  const p = parts.find(p => p.id===id);
  const d = id[0]==='G' ? 0 : i==='0' ? -60 : 60;
  const rad = p.angle*Math.PI/180;
  return [p.x+Math.round(d*Math.cos(rad)),p.y+Math.round(d*Math.sin(rad))];
}
function snapshot() { return JSON.stringify({parts,wires,selected,analysis:$('analysis').value}); }
function remember() {
  past.push(snapshot());
  if (past.length>64) past.shift();
  stale();
}
function stale() {
  if (worker) stop();
  $('status').className='';
  $('status').textContent = '変更があります。再解析してください。';
  $('csv').disabled=true;
}
function restore(raw) {
  const obj = JSON.parse(raw);
  const ids = new Set();
  for (const p of obj.parts) {
    if (!/^[RCLDIGV]\d+$/.test(p.id) || ids.has(p.id) || typeof p.value!=='string' ||
      !Number.isFinite(p.x) || !Number.isFinite(p.y) || ![0,90,180,270].includes(p.angle)) throw Error('部品データが不正です');
    ids.add(p.id);
  }
  const keys = new Set(obj.parts.flatMap(ports));
  if (!Array.isArray(obj.wires) || obj.wires.some(w=>!Array.isArray(w) || w.length!==2 || w.some(k=>!keys.has(k)))) throw Error('配線データが不正です');
  parts=obj.parts; wires=obj.wires; selected=obj.selected; start=null; $('analysis').value=obj.analysis;
  tab('diagram'); stale();
}
function netlist() {
  const group = new Map(parts.flatMap(ports).map(k=>[k,k]));
  for (const [a,b] of wires) {
    const from=group.get(a), to=group.get(b);
    for (const [k,v] of group) if (v===from) group.set(k,to);
  }
  const names=new Map();
  for (const p of parts) if (p.id[0]==='G') names.set(group.get(p.id+':0'),'0');
  const lines=['* kairo Studio'];
  let n=0;
  for (const p of parts) {
    if (p.id[0]==='G') continue;
    const nodes=ports(p).map(k=>{
      const id=group.get(k);
      if (!names.has(id)) names.set(id,['in','out'][n++] || 'n'+n);
      return names.get(id);
    });
    lines.push([p.id,...nodes,p.value].join(' '));
  }
  if (parts.some(p=>p.id[0]==='D')) lines.push('.model diode D(IS=1e-14 N=1)');
  return lines.concat($('analysis').value,'.end').join('\n');
}
function props() {
  $('undo').disabled=!past.length;
  const p=active();
  $('id').textContent = p?.id || (typeof selected==='number'?'配線':'—');
  $('value').value=p?.value||'';
  $('value').disabled=$('rotate').disabled=!p || p.id[0]==='G';
  $('remove').disabled=!p && typeof selected!=='number';
  $('tip').textContent=start?'接続先の端子を選択してください。背景を押すと解除します。':'部品をドラッグで移動。丸い端子を2つ選ぶと配線できます。';
}
function draw() {
  const paths=wires.map(([a,b],j)=>{
    const [x,y]=pin(a),[u,v]=pin(b);
    const d=b.startsWith('G') ? 'M'+x+' '+y+'V'+v+'H'+u : 'M'+x+' '+y+'H'+u+'V'+v;
    return '<path d="'+d+'" stroke="'+(selected===j?'#c56b16':'#197e72')+'" stroke-width="3"/><path data-wire="'+j+'" d="'+d+'" stroke="transparent" stroke-width="18"/>';
  });
  const symbols=parts.map(p=>{
    const kind=p.id[0], vertical=p.angle%180!==0;
    const mark=selected===p.id;
    const short=p.value.split('(')[0].slice(0,11);
    const label=kind==='G'?'': '<text x="'+(vertical?34:0)+'" y="'+(vertical?-5:-28)+'" text-anchor="'+(vertical?'start':'middle')+'">'+p.id+'<tspan x="'+(vertical?34:0)+'" dy="'+(vertical?21:66)+'" style="fill:#52716b">'+esc(short)+'</tspan></text>';
    return '<g data-id="'+p.id+'" transform="translate('+p.x+' '+p.y+')"><g transform="rotate('+p.angle+')">'+
      '<rect x="-49" y="-25" width="98" height="50" rx="8" fill="'+(mark?'#d9f2e8':'transparent')+'" stroke="'+(mark?'#4f9c82':'none')+'"/>'+
      '<g stroke="#163b38" stroke-width="3" fill="none" stroke-linejoin="round">'+
      (['I','V'].includes(kind)?'<circle r="24" fill="white"/>':'')+'<path d="'+signs[kind]+'"/></g></g>'+label+'</g>';
  });
  const terminals=parts.flatMap(ports).map(k=>{
    const [x,y]=pin(k);
    return '<g data-port="'+k+'"><circle cx="'+x+'" cy="'+y+'" r="13" fill="transparent"/><circle cx="'+x+'" cy="'+y+'" r="6" stroke="#007464" stroke-width="2.5" fill="'+(k===start?'#f9b344':'white')+'"/></g>';
  });
  $('board').innerHTML='<g fill="none">'+paths.join('')+'</g>'+symbols.join('')+terminals.join('');
}
function update() { draw(); props(); }
function tab(next) {
  mode=next;
  $('diagram').setAttribute('aria-pressed',mode==='diagram');
  $('code').setAttribute('aria-pressed',mode==='code');
  $('text').hidden=mode!=='code'; $('visual').hidden=mode==='code';
  if (mode==='code') $('deck').value=netlist();
  else update();
}
$('diagram').onclick=()=>{
  if (mode==='code' && $('deck').value!==netlist() && !confirm('SPICE の編集を破棄して元の回路図に戻りますか？')) return;
  tab('diagram'); stale();
};
$('code').onclick=()=>{if (mode!=='code') tab('code');};
$('example').onchange=e=>{if(e.target.value){example(e.target.value); e.target.value=''; run();}};
$('add').onclick=()=>{
  remember();
  const type=$('type').value;
  let i=1;
  while(parts.some(p=>p.id===type+i)) i++;
  selected=type+i;
  parts.push(part(selected,230+(parts.length%4)*50,185,0,defaults[type]));
  start=null; update();
};
$('clear').onclick=()=>{remember(); parts=[]; wires=[]; selected=start=null; update();};
$('undo').onclick=()=>{if(past.length) restore(past.pop());};
$('rotate').onclick=()=>{remember(); active().angle=(active().angle+90)%360; update();};
$('remove').onclick=()=>{
  remember();
  if (typeof selected==='number') wires.splice(selected,1);
  else {
    parts=parts.filter(p=>p.id!==selected);
    wires=wires.filter(w=>!w.some(k=>k.split(':')[0]===selected));
  }
  selected=start=null; update();
};
$('value').onfocus=()=>{if(active()){past.push(snapshot());if(past.length>64) past.shift();}};
$('value').oninput=()=>{if(active()){active().value=$('value').value.trim(); draw(); stale(); $('undo').disabled=false;}};
$('analysis').oninput=$('deck').oninput=$('wave').onchange=stale;
const board=$('board');
const position=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse());
board.onpointerdown=e=>{
  const key=e.target.closest('[data-port]')?.dataset.port;
  if(key) {
    if (start) {
      if(start!==key && !wires.some(w=>w.includes(start)&&w.includes(key))) {remember(); wires.push([start,key]);}
      start=null;
    } else start=key;
  } else {
    start=null;
    const wire=e.target.dataset.wire;
    selected=wire!==undefined?Number(wire):e.target.closest('[data-id]')?.dataset.id;
    if(active()){
      const {x,y}=position(e);
      drag={dx:x-active().x,dy:y-active().y,moved:false};
      board.setPointerCapture(e.pointerId);
    }
  }
  update();
};
board.onpointermove=e=>{
  if(!drag || !active()) return;
  const {x,y}=position(e);
  if(!drag.moved) {remember(); drag.moved=true;}
  const snap=(v,max)=>Math.min(max,Math.max(65,Math.round(v/5)*5));
  active().x=snap(x-drag.dx,535); active().y=snap(y-drag.dy,270);
  draw();
};
board.onlostpointercapture=board.onpointerup=board.onpointercancel=()=>{drag=null;props();};
function save(name,data) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}));
  link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
$('save').onclick=()=>mode==='diagram'?save('kairo.json',snapshot()):save('kairo.cir',$('deck').value);
$('export').onclick=()=>save('kairo.cir',$('deck').value);
$('load').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];
  if(!file) return;
  try {
    const data=await file.text();
    remember();
    if(file.name.toLowerCase().endsWith('.json')) restore(data);
    else {tab('code');$('deck').value=data;}
    stale();
  } catch(err){fail(err.message);}
  e.target.value='';
};

const fmt=x=>Number.isFinite(x)?Number(x.toPrecision(5)).toString():String(x);
function resultView() {
  const {head,rows}=result;
  // Avoid drawing a path across distinct .step / .mc cases.
  const table=rows.length===1 || rows.some(r=>r.some(x=>!Number.isFinite(x))) ||
    (!['time_s','frequency_Hz'].includes(head[0]) && !head[0].startsWith('sweep_'));
  $('table').hidden=!table;
  $('plot').style.display=table?'none':'block';
  $('probe').hidden=table;
  $('trace').hidden=table;
  $('mode').textContent=table?'計算結果':'選択点の値';
  if(table) {
    $('reading').textContent=rows.length===1?'1 点':rows.length+' 行';
    const records=rows.length===1?head.map((name,i)=>[name,rows[0][i]]):[head,...rows.slice(0,500)];
    $('table').innerHTML=records.map(r=>'<div>'+r.map(x=>'<span>'+esc(fmt(x))+'</span>').join('')+'</div>').join('');
    return;
  }
  const signals=head.map((name,i)=>new Option(name,i)).slice(1);
  const choice=head.findIndex(n=>/^V\(out\)(_mag)?$/i.test(n));
  $('trace').replaceChildren(...signals);
  $('trace').value=String(choice>0?choice:1);
  $('trace').disabled=false;
  $('cursor').max=rows.length-1;
  $('cursor').value=Math.floor(rows.length/4);
  plot();
}
function plot(){
  const {head,rows}=result;
  const col=Number($('trace').value);
  const log=head[0]==='frequency_Hz' && rows[0][0]>0;
  let lo=Infinity,hi=-Infinity, bottom=Infinity,top=-Infinity;
  const xs=rows.map(row=>log?Math.log10(row[0]):row[0]);
  const ys=rows.map(row=>row[col]);
  for(let j=0;j<rows.length;j++){
    lo=Math.min(lo,xs[j]);hi=Math.max(hi,xs[j]);
    bottom=Math.min(bottom,ys[j]);top=Math.max(top,ys[j]);
  }
  if(bottom===top){bottom-=1;top+=1;}
  const x=i=>92+435*(xs[i]-lo)/(hi-lo||1);
  const y=i=>246-211*(ys[i]-bottom)/(top-bottom);
  const tick=v=>Number(v.toPrecision(3));
  let grid='';
  for(let j=0;j<=4;j++){
    const px=92+435*j/4, py=246-211*j/4, h=lo+j*(hi-lo)/4;
    const label=log?10**h:h;
    grid+='<path stroke="#e2eae6" d="M92 '+py+'H527M'+px+' 35V246"/>'+
      '<text x="82" y="'+(py+5)+'" text-anchor="end">'+tick(bottom+(top-bottom)*j/4)+'</text>'+
      '<text x="'+px+'" y="269" text-anchor="middle">'+tick(label)+'</text>';
  }
  const axis=head[0]==='time_s'?'時間 (s)':head[0]==='frequency_Hz'?'周波数 (Hz)':head[0];
  $('plot').innerHTML=grid+'<text x="310" y="297" text-anchor="middle">'+esc(axis)+(log?' · log':'')+'</text>'+
    '<polyline fill="none" stroke="#007464" stroke-width="3" stroke-linejoin="round" points="'+rows.map((r,i)=>x(i)+','+y(i)).join(' ')+'"/>'+
    '<path id="guide" stroke="#be7120" stroke-dasharray="4 4"/><circle id="dot" fill="#be7120" r="5" stroke="white" stroke-width="2"/>';
  function move(){
    const j=Number($('cursor').value);
    $('coord').textContent=fmt(rows[j][0])+(head[0]==='time_s'?' s':head[0]==='frequency_Hz'?' Hz':'');
    $('reading').textContent=fmt(ys[j])+(head[col].endsWith('_deg')?'°':head[col].startsWith('V(')?' V':head[col].startsWith('I(')?' A':'');
    $('guide').setAttribute('d','M'+x(j)+' 35V246');
    $('dot').setAttribute('cx',x(j));$('dot').setAttribute('cy',y(j));
  }
  $('cursor').oninput=move;move();
}
$('trace').onchange=plot;
$('csv').onclick=()=>save('result.csv',csv);
function stop(){
  clearTimeout(timer);worker?.terminate();worker=null;
  $('run').textContent='▶　解析する';
}
function fail(reason){
  stop();
  $('status').className='error';$('status').textContent=reason;
}
function run(){
  if(worker){stop();$('status').textContent='解析を中止しました。';return;}
  const text=mode==='diagram'?netlist():$('deck').value;
  $('status').className='';$('status').textContent='Shiki で解析中…';
  $('run').textContent='■　中止';$('csv').disabled=true;
  $('plot').innerHTML=''; $('table').hidden=$('probe').hidden=$('trace').hidden=true;$('reading').textContent='—';
  worker=new Worker('worker.js',{type:'module'});
  worker.onerror=()=>fail('エンジンを読み込めません。ページを再読み込みしてください。');
  timer=setTimeout(()=>fail('60 秒で解析を停止しました。点数を減らしてください。'),60000);
  worker.onmessage=({data})=>{
    stop();
    if(data.tag!=='Ok'){fail(data.value);return;}
    csv=data.value;
    const [first,...lines]=csv.trim().split('\n');
    const head=first.split(',');
    const rows=lines.map(line=>line.split(',').map(v=>Number.isFinite(Number(v))?Number(v):v));
    result={head,rows};
    $('csv').disabled=false;
    $('status').textContent='解析完了　·　'+rows.length+' 行　/　'+head.length+' 列'+(rows.length>500&&!$('table').hidden?'　先頭 500 行を表示':'');
    resultView();
  };
  worker.postMessage({text,wave:mode==='code' && $('wave').checked});
}
$('run').onclick=run;
example('rc');
run();
