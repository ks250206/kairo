const $ = id => document.getElementById(id);
const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const defaults = {R:'1k', C:'1u', L:'1m', V:'5', I:'1m', D:'diode', G:'0', M:'nmos', Q:'npn', A:'100k'};
const signs = {
  X:'M-60 0H-45V-29H45V29H-45V0M45 0H60',
  P:'M0 0H-23L-35 -12H-50V12H-35L-23 0',
  R:'M-60 0H-34L-27 -12L-14 12L0 -12L14 12L27 -12L34 0H60',
  C:'M-60 0H-7M-7 -22V22M7 -22V22M7 0H60',
  L:'M-60 0H-32a8 11 0 0 1 16 0a8 11 0 0 1 16 0a8 11 0 0 1 16 0a8 11 0 0 1 16 0H60',
  D:'M-60 0H-15V-18L15 0L-15 18V0M15 -18V18M15 0H60',
  V:'M-60 0H-24M24 0H60M-15 0H-5M-10 -5V5M10 -5V5',
  I:'M-60 0H-24M24 0H60M-12 0H12L4 -8M12 0L4 8',
  M:'M0 -60V-21H-9M0 60V21H-9M-9 -26V-15M-9 -6V6M-9 15V26M-9 0H0V21M-17 -23V23M-60 0H-17',
  Q:'M0 -60V-29L-15 -12M-15 12L0 29V60M-15 -23V23M-60 0H-15',
  A:'M-32 -40V40L38 0ZM-60 -20H-32M-60 20H-32M38 0H60M-26 -16H-14M-20 -22V-10M-26 16H-14',
  G:'M0 0V12M-18 12H18M-11 19H11M-5 26H5'
};
let parts, wires, selected, start, drag, past = [], future = [], mode = 'diagram', worker, timer, csv, result;
const part = (id,x,y,angle,value) => ({id,x,y,angle,value});
let probing=false;
let sheets=[], current=0, clipboard=null;
const groupIds=new Set();
const pinsOf=s=>s.parts.filter(p=>p.id.startsWith('P')).sort((a,b)=>Number(a.id.slice(1))-Number(b.id.slice(1)));
const pinName=p=>'pin_'+p.value.toLowerCase();
const cell=(p,list=sheets)=>list.find(s=>s.name===p.value);
const chosen=()=>parts.filter(p=>groupIds.has(p.id)||p.id===selected);
function instances() {
  const paths=[];
  let count=0;
  function visit(s,path){
    if(++count>4096)return;
    if(s===sheets[current]){paths.push(path.join('.'));return;}
    for(const p of s.parts)if(p.id.startsWith('X'))visit(cell(p),[...path,p.id]);
  }
  visit(sheets[0],[]);
  return paths;
}
$('addPin').onclick=()=>{
  const pins=pinsOf(sheets[current]);
  const name=prompt('端子名を入力してください。','P'+(pins.length+1))?.trim().toUpperCase();
  if(!name)return;
  if(!/^[A-Z][A-Z0-9_]{0,15}$/.test(name)||pins.some(p=>p.value.toUpperCase()===name)){
    fail('未使用の端子名を英字で始まる英数字と _ で入力してください（16文字以内）。');return;
  }
  remember(); groupIds.clear();
  selected='P'+(pins.length+1);
  const right=pins.length%2;
  parts.push(part(selected,right?500:100,100+70*Math.floor(pins.length/2),right?180:0,name));
  fit(); update();
};
// Keep the wires on every instance aligned with the remaining ports.
function removePin(id) {
  const slot=Number(id.slice(1))-1;
  for(const s of sheets){
    const refs=s.parts.filter(p=>p.id[0]==='X'&&p.value===sheets[current].name);
    for(const x of refs){
      s.wires=s.wires.filter(w=>!w.includes(x.id+':'+slot)).map(w=>w.map(k=>{
        const [ref,i]=k.split(':');
        return ref===x.id && +i>slot?ref+':'+(+i-1):k;
      }));
    }
  }
  for(const p of pinsOf(sheets[current]))if(+p.id.slice(1)>slot+1){
    const next='P'+(+p.id.slice(1)-1);
    wires=wires.map(w=>w.map(k=>k===p.id+':0'?next+':0':k));
    p.id=next;
  }
}
function rcSheet(name) {
  return {name,selected:'R1',parts:[part('P1',100,100,0,'IN'),part('P2',500,100,180,'OUT'),
    part('R1',240,100,0,'1k'),part('C1',400,160,90,'1u'),part('G1',400,260,0,'0')],
    wires:[['P1:0','R1:0'],['R1:1','C1:0'],['C1:0','P2:0'],['C1:1','G1:0']]};
}
function syncSheet() {
  Object.assign(sheets[current],{parts,wires,selected});
}
function editSheet(index) {
  groupIds.clear();
  current=index;
  ({parts,wires,selected}=sheets[index]);
  start=drag=null; fit();
  setProbe(false);
  update();
}
function reaches(list,from,target,seen=new Set()) {
  if(from===target)return true;
  if(seen.has(from))return false;
  seen.add(from);
  const sheet=list.find(s=>s.name===from);
  if(!sheet)throw Error('参照先のサブ回路がありません。');
  return sheet.parts.some(p=>p.id.startsWith('X')&&reaches(list,p.value,target,seen));
}
function available() {
  return sheets.slice(1).filter(s=>!reaches(sheets,s.name,sheets[current].name)).map(s=>s.name);
}
$('sheet').onchange=()=>{syncSheet(); editSheet(Number($('sheet').value));};
$('createSheet').onclick=()=>{
  const name=prompt('サブ回路名を入力してください。英字で始まる英数字と _ が使えます。','filter'+sheets.length)?.trim().toLowerCase();
  if(!name)return;
  if(!/^[a-z][a-z0-9_]{0,23}$/.test(name)||name==='studio_op'||sheets.some(s=>s.name===name)){
    fail('未使用のサブ回路名を半角英数字と _ で入力してください。');return;
  }
  remember();
  sheets.push(rcSheet(name));
  editSheet(sheets.length-1);
};
$('openSheet').onclick=()=>{
  const ref=active()?.value;
  syncSheet();
  const next=sheets.findIndex(s=>s.name===ref);
  if(next>0)editSheet(next);
};
$('deleteSheet').onclick=()=>{
  if(!current||$('deleteSheet').disabled)return;
  remember();
  sheets.splice(current,1);
  editSheet(0);
};

const pinNames={M:['D','G','S'],Q:['C','B','E'],A:['+','−','OUT']};
const offsets={J:[[0,0]],P:[[0,0]],M:[[0,-60],[-60,0],[0,60]],Q:[[0,-60],[-60,0],[0,60]],A:[[-60,-20],[-60,20],[60,0]],G:[[0,0]]};
const modelCards={nmos:'NMOS(VTO=1 KP=5m LAMBDA=0.01)',pmos:'PMOS(VTO=-1 KP=2m LAMBDA=0.01)',npn:'NPN(IS=1e-15 BF=120 VAF=100)',pnp:'PNP(IS=1e-15 BF=80 VAF=80)'};
function example(which) {
  groupIds.clear(); clipboard=null;
  stop();
  setProbe(false);
  parts = [part('V1',130,168,90,'5'),part('R1',300,108,0,'1k'),
    part('C1',470,168,90,'1u'),part('G1',300,264,0,'0')];
  if (which==='divider') parts[2] = part('R2',470,168,90,'2k');
  if (which==='sine') parts[0].value='SIN(0 1 1k)';
  if (which==='rc') parts[0].value = 'PULSE(0 5 100u 20u 20u 6m 10m)';
  if (['noise','filter'].includes(which)) parts[0].value = 'AC 1';
  const last = parts[2].id;
  wires = [['V1:0','R1:0'],['R1:1',last+':0'],['V1:1','G1:0'],[last+':1','G1:0']];
  $('analysis').value = {sine:'.tran 10u 5m',rc:'.tran 25u 5m',divider:'.op',filter:'.ac dec 24 1 100k',noise:'.noise V(out) V1 dec 20 1 100k'}[which] || '.op';
  selected='R1'; start=null; past=[];future=[];
  if (which==='mos'||which==='bjt') {
    const mos=which==='mos', q=mos?'M1':'Q1';
    parts=[part('V1',80,180,90,'0'),part(q,330,180,0,mos?'nmos':'npn'),
      part('V2',530,180,90,'5'),part('R1',430,70,0,'1k'),part('G1',330,280,0,'0')];
    wires=[['V1:1','G1:0'],[q+':2','G1:0'],['V2:1','G1:0'],['R1:0',q+':0'],['R1:1','V2:0']];
    if(mos) wires.push(['V1:0','M1:1']);
    else {parts.push(part('R2',175,120,0,'10k'));wires.push(['V1:0','R2:0'],['R2:1','Q1:1']);}
    $('analysis').value='.dc V1 0 5 0.05';
    selected=q;
  }
  if(which==='amp') {
    parts=[part('V1',90,180,90,'AC 1'),part('A1',290,140,0,'100k'),part('R1',510,180,90,'10k'),part('G1',290,280,0,'0')];
    wires=[['V1:0','A1:0'],['V1:1','G1:0'],['R1:1','G1:0'],['A1:2','R1:0'],['A1:1','A1:2']];
    $('analysis').value='.ac dec 20 10 10meg';
    selected='A1';
  }
  current=0;
  sheets=[{name:'main'}];
  if(which==='cascade') {
    sheets.push(rcSheet('lowpass'));
    parts=[part('V1',80,160,90,'AC 1'),part('R1',520,160,90,'10k'),part('G1',300,260,0,'0'),
      part('X1',210,100,0,'lowpass'),part('X2',390,100,0,'lowpass')];
    wires=[['V1:0','X1:0'],['X1:1','X2:0'],['X2:1','R1:0'],['V1:1','G1:0'],['R1:1','G1:0']];
    $('analysis').value='.ac dec 20 1 10k';
    selected='X1';
  }
  syncSheet(); fit();
  tab('diagram');
  if(which==='line'){
    tab('code');
    $('deck').value='V1 src 0 PULSE(0 1 1n 0.1n 0.1n 20n 50n)\nRs src in 50\nT1 in 0 out 0 Z0=50 TD=5n\nR1 out 0 50\n.tran 50p 10n\n.end';
  }
  if (which==='four') {
    tab('code');
    $('deck').value='B1 out 0 V={sin(2*pi*1k*time)+0.05*sin(2*pi*2k*time)}\nR1 out 0 1k\n.tran 15.625u 1m\n.four 1k v(out)\n.end';
  }
}
const active = () => parts.find(p => p.id===selected);
function tips(p,list=sheets){
  if(p.id[0]!=='X')return offsets[p.id[0]]||[[-60,0],[60,0]];
  const pins=pinsOf(cell(p,list));
  const middle=(Math.ceil(pins.length/2)-1)/2;
  return pins.map((_,i)=>[i%2?60:-60,40*(Math.floor(i/2)-middle)]);
}
const ports=p=>tips(p).map((_,i)=>p.id+':'+i);
function pin(key) {
  const [id,i] = key.split(':');
  const p = parts.find(p => p.id===id);
  const [dx,dy]=tips(p)[i], rad=p.angle*Math.PI/180;
  return [p.x+Math.round(dx*Math.cos(rad)-dy*Math.sin(rad)),p.y+Math.round(dx*Math.sin(rad)+dy*Math.cos(rad))];
}
function setProbe(on) {
  probing=on;start=null;$('pick').setAttribute('aria-pressed',on);
}
$('pick').onclick=()=>{setProbe(!probing);update();};
$('standard').onchange=()=>draw();
function snapshot() {
  syncSheet();
  return JSON.stringify({...sheets[0],subcircuits:sheets.slice(1),current,analysis:$('analysis').value});
}
function remember() {
  future=[];past.push(snapshot());
  if (past.length>64) past.shift();
  stale();
}
function stale() {
  if (worker) stop();
  result=null;setProbe(false);
  $('plots').hidden=$('probe').hidden=$('trace').hidden=true;
  $('status').className='';
  $('status').textContent = '変更があります。再解析してください。';
  $('csv').disabled=true;
}
function validateSheet(obj,root,list) {
  if(typeof (obj.params??'')!=='string')throw Error('パラメータが不正です。');
  if(!/^[a-z][a-z0-9_]{0,23}$/.test(obj.name)||obj.name==='studio_op'||!Array.isArray(obj.parts))throw Error('回路名が不正です。');
  const ids = new Set();
  for (const p of obj.parts) {
    if (!/^[RCLDIGVMQAXPJ]\d+$/.test(p.id) || ids.has(p.id) || typeof p.value!=='string' ||
      !Number.isFinite(p.x) || !Number.isFinite(p.y) || ![0,90,180,270].includes(p.angle)) throw Error('部品データが不正です');
    if ((p.id[0]==='M'&&!['nmos','pmos'].includes(p.value)) || (p.id[0]==='Q'&&!['npn','pnp'].includes(p.value))) throw Error('モデル指定を確認してください。');
    if(typeof (p.params??'')!=='string'||(p.id[0]==='X'&&!cell(p,list)))throw Error('サブ回路の指定が不正です。');
    if(p.id.startsWith('P')&&(root||!/^[a-z][a-z0-9_]{0,15}$/i.test(p.value)))throw Error('ポートの指定が不正です。');
    ids.add(p.id);
  }
  const pins=pinsOf(obj);
  if(!root&&(!pins.length||pins.some((p,i)=>p.id!=='P'+(i+1))||new Set(pins.map(pinName)).size!==pins.length))throw Error('端子の指定を確認してください。');
  const keys=new Set(obj.parts.flatMap(p=>tips(p,list).map((_,i)=>p.id+':'+i)));
  if (!Array.isArray(obj.wires) || obj.wires.some(w=>!Array.isArray(w) || w.length!==2 || w.some(k=>!keys.has(k)))) throw Error('配線データが不正です');
  return {name:obj.name,params:obj.params||'',parts:obj.parts,wires:obj.wires,selected:obj.selected};
}
function restore(raw) {
  const obj=JSON.parse(raw);
  const list=[{...obj,name:'main'},...(obj.subcircuits||[])];
  const next=list.map((s,i)=>validateSheet(s,i===0,list));
  if(new Set(next.map(s=>s.name)).size!==next.length)throw Error('サブ回路名が重複しています。');
  for(const sheet of next)for(const p of sheet.parts)if(p.id.startsWith('X')){
    if(p.value==='main'||reaches(next,p.value,sheet.name))throw Error('サブ回路の循環参照です。');
  }
  sheets=next;
  $('analysis').value=obj.analysis;
  editSheet(Number.isInteger(obj.current)&&sheets[obj.current]?obj.current:0);
  tab('diagram'); stale();
}
function parameters(obj){
  const text=(obj.params||'').trim();
  if(text && !text.split(/\s+/).every(t=>/^[a-z_]\w*=.+$/i.test(t)))throw Error((obj.id||obj.name)+' のパラメータを r=1k c=1u の形式で指定してください。');
  return text;
}
function sheetLines(sheet,terminals,used) {
  const {parts,wires,name}=sheet;
  const group = new Map(parts.flatMap(ports).map(k=>[k,k]));
  for (const [a,b] of wires) {
    const from=group.get(a), to=group.get(b);
    for (const [k,v] of group) if (v===from) group.set(k,to);
  }
  const names=new Map();
  for (const p of parts) if (p.id[0]==='G') names.set(group.get(p.id+':0'),'0');
  const lines=[];
  let n=0;
  if(name!=='main'){
    const pins=pinsOf(sheet), params=parameters(sheet);
    lines.push('.subckt '+name+' '+pins.map(pinName).join(' ')+(params?' params: '+params:''));
    for(const p of pins){
      const port=p.id+':0',label=pinName(p);
      const key=group.get(port);
      if(names.has(key))throw Error(name+' の入出力ポートを互いに、または接地に直接つなぐことはできません。');
      names.set(key,label);
    }
  }
  for (const p of parts) {
    if ('GPJ'.includes(p.id[0])) continue;
    const nodes=ports(p).map(k=>{
      const id=group.get(k);
      if (!names.has(id)) names.set(id,['in','out'][n++] || 'n'+n);
      terminals.set(k,names.get(id));
      return names.get(id);
    });
    if (p.id[0]==='M' || p.id[0]==='Q') {
      if (p.id[0]==='M') nodes.push(nodes[2]);
      used.add(p.value);
      lines.push([p.id,...nodes,'studio_'+p.value].join(' '));
    } else if (p.id[0]==='A') {
      lines.push(['X'+p.id,...nodes,'studio_op','gain='+p.value].join(' '));
    } else {
      const params=p.id[0]==='X'?parameters(p):'';
      lines.push([p.id,...nodes,p.value].join(' ')+(params?' '+params:''));
    }
  }
  for(const [k,id] of group)if(names.has(id))terminals.set(k,names.get(id));
  if(name!=='main')lines.push('.ends '+name);
  return lines;
}
function netlist(terminals) {
  syncSheet();
  const used=new Set();
  const lines=['* kairo Studio'];
  const all=sheets.filter(s=>reaches(sheets,'main',s.name));
  const maps=new Map();
  for(const s of all){
    const local=new Map();
    maps.set(s,local);
    lines.push(...sheetLines(s,local,used));
  }
  if(terminals){
    let parent=sheets[0], nodes=maps.get(parent), prefix='';
    for(const id of $('instance').value.split('.').filter(Boolean)){
      const child=cell(parent.parts.find(p=>p.id===id));
      const external=new Map(pinsOf(child).map((p,i)=>[pinName(p),nodes.get(id+':'+i)]));
      prefix+=id+'.';
      nodes=new Map([...maps.get(child)].map(([k,n])=>[k,external.get(n)??(n==='0'?n:prefix+n)]));
      parent=child;
    }
    nodes.forEach((v,k)=>terminals.set(k,v));
  }
  const parts=all.flatMap(s=>s.parts);
  for(const model of used) lines.push('.model studio_'+model+' '+modelCards[model]);
  if (parts.some(p=>p.id[0]==='A')) lines.push('.subckt studio_op plus minus out params: gain=100k',
    'Eol v 0 plus minus {gain}', 'Rdom v w 1k', 'Cdom w 0 15.9154943u', 'Ebuf y 0 w 0 1', 'Rout y out 50', '.ends studio_op');
  if (parts.some(p=>p.id[0]==='D')) lines.push('.model diode D(IS=1e-14 N=1)');
  return lines.concat($('analysis').value,'.end').join('\n');
}
function props() {
  syncSheet();
  const targets=available();
  $('sheet').replaceChildren(...sheets.map((s,i)=>new Option(i?'↳ '+s.name:'トップ回路',i,false,current===i)));
  const paths=instances(), path=$('instance').value;
  $('instance').replaceChildren(...paths.map(n=>new Option(n,n,false,n===path)));
  $('instance').hidden=!current||!paths.length;
  $('pick').disabled=!paths.length;
  $('definition').hidden=$('addPin').hidden=!current;
  $('defaults').value=sheets[current].params||'';
  $('copy').disabled=!chosen().some(p=>p.id[0]!=='P');
  $('paste').disabled=!clipboard||clipboard.parts.some(p=>p.id[0]==='X'&&!targets.includes(p.value));
  $('deleteSheet').hidden=current===0;
  $('deleteSheet').disabled=sheets.some(s=>s.parts.some(p=>p.id[0]==='X'&&p.value===sheets[current].name));
  $('deleteSheet').title=$('deleteSheet').disabled?'参照している X 部品を先に削除してください。':'';
  $('type').querySelector('[value=X]').disabled=!targets.length;
  if(!targets.length&&$('type').value==='X')$('type').value='R';
  $('undo').disabled=!past.length;
  $('redo').disabled=!future.length;
  const p=active();
  $('override').hidden=p?.id[0]!=='X';
  $('params').value=p?.params||'';
  $('id').textContent = groupIds.size>1?groupIds.size+' 個':p?.id || (typeof selected==='number'?'配線':'—');
  const kind=p?.id[0], options=kind==='M'?['nmos','pmos']:kind==='Q'?['npn','pnp']:kind==='X'?targets:[];
  $('openSheet').hidden=kind!=='X';
  $('polarity').hidden=!options.length;
  $('value').hidden=!!options.length;
  $('polarity').replaceChildren(...options.map(k=>new Option(k.toUpperCase(),k,false,k===p.value)));
  $('value').value=p?.value||'';
  $('value').setAttribute('aria-label',kind==='A'?'開ループ利得':'部品値');
  $('value').disabled=$('rotate').disabled=!p || 'GPJ'.includes(kind);
  $('remove').disabled=(kind==='P'&&pinsOf(sheets[current]).length<=1)||(!p && typeof selected!=='number');
  $('tip').textContent=probing?'端子を押すと電圧、部品を押すと電流を選びます。':start?'接続先の端子か、分岐させる配線を選択してください。':kind==='X'?'「内部を編集」で定義を変更できます。個別の値で既定値を上書きできます。':current?'既定値に r=1k と入力し、部品値に {r} を指定できます。解析はトップ回路全体に対して実行します。':kind==='M'?'端子は D・G・S。バルクはソースに接続されます。':kind==='Q'?'端子は C・B・E。矢印はエミッタ側です。':kind==='A'?'数値は開ループ利得です。支配極 10 Hz、出力抵抗 50 Ω。':'端子同士を選んで配線。Shift＋クリックで複数選択。背景をドラッグで移動。';
}
// Rank orthogonal routes by crossings with component bodies, length and bends.
function route(a,b,x,y,u,v) {
  const from=[x,y], to=[u,v];
  const choices=[[from,[x,v],to],[from,[u,y],to]];
  const boxes=parts.filter(p=>!'GPJ'.includes(p.id[0])).map(p=>{
    const [w,h]=pinNames[p.id[0]]?[40,42]:p.angle%180?[24,38]:[38,24];
    return [p.x-w,p.x+w,p.y-h,p.y+h];
  });
  for(const m of [Math.round((y+v)/2),y+60,y-60, v+80,v-80,24,310]){
    if(m>0&&m<336) choices.push([from,[x,m],[u,m],to]);
  }
  for(const m of [Math.round((x+u)/2),x-60,x+60,u-60,u+60,20,580]){
    if(m>0&&m<600) choices.push([from,[m,y],[m,v],to]);
  }
  let best,minimum=Infinity;
  for(const path of choices){
    let cost=path.length*5;
    for(let j=1;j<path.length;j++){
      const [l,t]=path[j-1], [r,s]=path[j];
      if(l===r&&t===s)continue;
      cost+=Math.abs(l-r)+Math.abs(t-s);
      for(const [x0,x1,y0,y1] of boxes) {
        if(Math.max(l,r)>x0&&Math.min(l,r)<x1&&Math.max(t,s)>y0&&Math.min(t,s)<y1)cost+=2000;
      }
      // The ground terminal is approached above or from the side.
      if((a.startsWith('G')&&l===x&&r===x&&s>y) || (b.startsWith('G')&&l===u&&r===u&&t>v)) cost+=500;
    }
    if(cost<minimum){minimum=cost;best=path;}
  }
  return 'M'+best.map(p=>p.join(' ')).join('L');
}

function draw() {
  const paths=wires.map(([a,b],j)=>{
    const [x,y]=pin(a),[u,v]=pin(b);
    const d=route(a,b,x,y,u,v);
    return '<path d="'+d+'" stroke="'+(selected===j?'#c56b16':'#197e72')+'" stroke-width="3"/><path data-wire="'+j+'" d="'+d+'" stroke="transparent" stroke-width="18"/>';
  });
  const symbols=parts.map(p=>{
    const kind=p.id[0], vertical=pinNames[kind]?p.angle%180===0:p.angle%180!==0;
    if(kind==='J')return '';
    let path=signs[kind];
    if(kind==='X'){
      const pins=tips(p), h=29+Math.abs(pins[0][1]);
      path='M-45 '+(-h)+'H45V'+h+'H-45Z'+pins.map(([x,y])=>'M'+x+' '+y+'H'+(x*.75)).join('');
    }
    if(kind==='R' && $('standard').value==='iec')path='M-60 0H-32V-12H32V12H-32V0M32 0H60';
    if(kind==='Q') path+=p.value==='pnp'?'M-12 16L-3 18M-12 16L-11 25':'M-3 26L-12 24M-3 26L-4 17';
    if(kind==='M') path+=p.value==='pmos'?'M-1 0L-6 -4M-1 0L-6 4':'M-9 0L-4 -4M-9 0L-4 4';
    const mark=selected===p.id||groupIds.has(p.id);
    const short=p.value.split('(')[0].slice(0,11);
    const label=kind==='G'?'':kind==='P'?'<text y="-23" text-anchor="middle">'+esc(p.value)+'</text>':kind==='X'?'<text text-anchor="middle" y="-4">'+p.id+'<tspan x="0" dy="19">'+esc(p.value.slice(0,8))+'</tspan></text>':kind==='A'?'<text text-anchor="middle" y="-48">'+p.id+' · '+esc(short)+'</text>': '<text x="'+(vertical?34:0)+'" y="'+(vertical?-5:-28)+'" text-anchor="'+(vertical?'start':'middle')+'">'+p.id+'<tspan x="'+(vertical?34:0)+'" dy="'+(vertical?21:66)+'" style="fill:#52716b">'+esc(short)+'</tspan></text>';
    return '<g data-id="'+p.id+'" transform="translate('+p.x+' '+p.y+')"><g transform="rotate('+p.angle+')">'+
      '<rect x="-49" y="-25" width="98" height="50" rx="8" fill="'+(mark?'#d9f2e8':'transparent')+'" stroke="'+(mark?'#4f9c82':'none')+'"/>'+
      '<g stroke="#163b38" stroke-width="3" fill="none" stroke-linejoin="round">'+
      (['I','V'].includes(kind)?'<circle r="24" fill="white"/>':'')+'<path d="'+path+'"/></g></g>'+label+'</g>';
  });
  const terminals=parts.flatMap(ports).map(k=>{
    const [x,y]=pin(k);
    const [id,idx]=k.split(':');
    const p=parts.find(p=>p.id===id);
    const hint=id.startsWith('X')?esc(pinsOf(cell(p))[idx].value):id.startsWith('A')?null:pinNames[id[0]]?.[idx];
    const dx=Math.sign(x-p.x),dy=Math.sign(y-p.y);
    if(id.startsWith('X')&&hint) {
      return '<text text-anchor="middle" x="'+(x+(p.angle%180?23:0))+'" y="'+(y+(p.angle%180?5:-13))+'">'+hint+'</text>'+terminal(k,x,y);
    }
    const name=hint?'<text text-anchor="middle" x="'+(x-17*dx+17*Math.abs(dy))+'" y="'+(y-17*dy+4*Math.abs(dy)-13*Math.abs(dx))+'">'+hint+'</text>':'';
    return name+terminal(k,x,y);
  });
  function terminal(k,x,y) {
    return '<g data-port="'+k+'"><circle cx="'+x+'" cy="'+y+'" r="13" fill="transparent"/><circle cx="'+x+'" cy="'+y+'" r="6" stroke="#007464" stroke-width="2.5" fill="'+(k===start?'#f9b344':k[0]==='J'?'#007464':'white')+'"/></g>';
  }
  $('board').innerHTML='<g fill="none">'+paths.join('')+'</g>'+symbols.join('')+terminals.join('');
}
function update() { draw(); props(); }
function tab(next) {
  if(next==='code'){
    try{$('deck').value=netlist();}catch(err){fail(err.message);return;}
  }
  mode=next;
  $('diagram').setAttribute('aria-pressed',mode==='diagram');
  $('code').setAttribute('aria-pressed',mode==='code');
  $('text').hidden=mode!=='code'; $('visual').hidden=mode==='code';
  if(mode==='diagram')update();
}
$('diagram').onclick=()=>{
  if (mode==='code' && $('deck').value!==netlist() && !confirm('SPICE の編集を破棄して元の回路図に戻りますか？')) return;
  tab('diagram'); stale();
};
$('code').onclick=()=>{if (mode!=='code') tab('code');};
$('example').onchange=e=>{if(e.target.value){example(e.target.value); e.target.value=''; run();}};
$('add').onclick=()=>{
  remember();
  groupIds.clear();
  const type=$('type').value;
  let i=1;
  while(parts.some(p=>p.id===type+i)) i++;
  selected=type+i;
  const slots=[ [200,200],[380,200],[200,70],[390,70],[90,250],[510,250],[300,170] ];
  const [x,y]=slots.find(([x,y])=>parts.every(p=>Math.hypot(p.x-x,p.y-y)>65))||[300,170];
  const v=board.viewBox.baseVal;
  const visible=x>v.x && x<v.x+v.width && y>v.y && y<v.y+v.height;
  parts.push(part(selected,visible?x:v.x+v.width/2,visible?y:v.y+v.height/2,0,type==='X'?available()[0]:defaults[type]));
  start=null; update();
};
$('clear').onclick=()=>{remember(); groupIds.clear(); parts=parts.filter(p=>p.id.startsWith('P')); wires=[]; selected=start=null; update();};
$('undo').onclick=()=>{if(past.length){future.push(snapshot());restore(past.pop());}};
$('redo').onclick=()=>{if(future.length){past.push(snapshot());restore(future.pop());}};
document.addEventListener('keydown',event=>{
  if(mode!=='diagram'||event.target.matches('input,textarea,select')||!(event.ctrlKey||event.metaKey))return;
  const key=event.key.toLowerCase();
  if((key==='c'||key==='v')&&!window.getSelection().toString()){
    event.preventDefault();$(key==='c'?'copy':'paste').click();
  }
  if(key==='z'||key==='y'){event.preventDefault();$(key==='y'||event.shiftKey?'redo':'undo').click();}
});
$('polarity').onchange=()=>{
  remember();
  const p=active();
  p.value=$('polarity').value;
  if(p.id[0]==='X'){
    const valid=ports(p);
    wires=wires.filter(w=>w.every(k=>!k.startsWith(p.id+':')||valid.includes(k)));
    p.params='';
  }
  update();
};
for(const id of ['defaults','params']){
  $(id).onfocus=()=>{changed=false;};
  $(id).oninput=()=>{
    if(!changed){remember();changed=true;}
    (id==='params'?active():sheets[current]).params=$(id).value;
    stale();$('undo').disabled=false;$('redo').disabled=true;
  };
}
$('rotate').onclick=()=>{remember(); active().angle=(active().angle+90)%360; update();};
$('remove').onclick=()=>{
  const pin=active()?.id[0]==='P';
  if(pin&&!confirm('この端子と、各インスタンスで端子につながる配線を削除しますか？'))return;
  remember();
  if (typeof selected==='number') wires.splice(selected,1);
  else {
    const ids=new Set(chosen().map(p=>p.id));
    parts=parts.filter(p=>!ids.has(p.id));
    wires=wires.filter(w=>!w.some(k=>ids.has(k.split(':')[0])));
    if(pin){syncSheet();removePin(selected);}
  }
  groupIds.clear(); selected=start=null; update();
};
$('multi').onclick=()=>{
  const on=$('multi').getAttribute('aria-pressed')!=='true';
  $('multi').setAttribute('aria-pressed',on);
  if(!on){groupIds.clear();update();}
};
const nextId=kind=>{
  let i=1;
  while(parts.some(p=>p.id===kind+i))i++;
  return kind+i;
};
$('copy').onclick=()=>{
  const items=chosen().filter(p=>p.id[0]!=='P');
  const ids=new Set(items.map(p=>p.id));
  // Copy intermediate junctions when their entire branch is selected.
  for(const p of parts.filter(p=>p.id[0]==='J')){
    const peers=wires.filter(w=>w.includes(p.id+':0')).flat().filter(k=>k!==p.id+':0');
    if(peers.length&&peers.every(k=>ids.has(k.split(':')[0]))){items.push(p);ids.add(p.id);}
  }
  clipboard=structuredClone({parts:items,wires:wires.filter(w=>w.every(k=>ids.has(k.split(':')[0])))});
  props();
};
$('paste').onclick=()=>{
  remember();groupIds.clear();
  const ids=new Map();
  let delta=40;
  while(clipboard.parts.some(p=>parts.some(q=>p.x+delta===q.x && p.y+delta===q.y)))delta+=40;
  for(const p of clipboard.parts){
    selected=nextId(p.id[0]);ids.set(p.id,selected);
    groupIds.add(selected);
    parts.push({...p,id:selected,x:p.x+delta,y:p.y+delta});
  }
  for(const w of clipboard.wires)wires.push(w.map(k=>{
    const [id,i]=k.split(':');return ids.get(id)+':'+i;
  }));
  selected=[...groupIds].find(id=>id[0]!=='J');
  fit();update();
};
let changed=false;
$('value').onfocus=$('analysis').onfocus=()=>{changed=false;};
$('value').oninput=()=>{if(active()){if(!changed){remember();changed=true;}active().value=$('value').value.trim(); draw(); stale(); $('undo').disabled=false;$('redo').disabled=true;}};
$('analysis').onbeforeinput=()=>{if(!changed){remember();changed=true;$('undo').disabled=false;$('redo').disabled=true;}};
$('analysis').oninput=$('deck').oninput=$('wave').onchange=stale;
const board=$('board');
const position=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse());
function viewport(x,y,w){
  const h=w*336/600;
  board.setAttribute('viewBox',[x,y,w,h].join(' '));
  board.style.backgroundSize=(1000/w)+'% '+(1000/h)+'%';
  board.style.backgroundPosition=((5-x%10)/(w-10)*100)+'% '+((5-y%10)/(h-10)*100)+'%';
}
function fit(){
  let l=0,t=0,r=600,b=336;
  for(const p of parts){
    const pad=p.id[0]==='X'?75+Math.abs(tips(p)[0][1]):72;
    l=Math.min(l,p.x-pad);r=Math.max(r,p.x+pad);
    t=Math.min(t,p.y-pad);b=Math.max(b,p.y+pad);
  }
  const width=Math.max(r-l,(b-t)*600/336);
  viewport((r+l-width)/2,(t+b-width*336/600)/2,width);
}
function zoom(factor,point){
  const v=board.viewBox.baseVal;
  const x=point?.x??v.x+v.width/2,y=point?.y??v.y+v.height/2;
  const w=Math.max(100,Math.min(50000,v.width*factor));
  viewport(x+(v.x-x)*w/v.width,y+(v.y-y)*w/v.width,w);
}
$('larger').onclick=()=>zoom(.8);
$('smaller').onclick=()=>zoom(1.25);
$('fit').onclick=fit;
board.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?.9:1/.9,position(e));};
function branch(e,index){
  const [a,b]=wires[index],from=start;
  if(from===a||from===b)return;
  const {x,y}=position(e);
  let best=Infinity,point;
  const path=e.target.getAttribute('d').slice(1).split('L').map(s=>s.split(' ').map(Number));
  for(let i=1;i<path.length;i++){
    const [l,t]=path[i-1],[r,bottom]=path[i];
    const clamp=(x,a,b)=>Math.max(Math.min(a,b),Math.min(Math.max(a,b),Math.round(x)));
    const u=clamp(x,l,r),v=clamp(y,t,bottom),distance=Math.hypot(u-x,v-y);
    if(distance<best){best=distance;point=[u,v];}
  }
  remember();
  const id=nextId('J'),j=id+':0';
  parts.push(part(id,...point,0,''));
  wires.splice(index,1,[a,j],[j,b],[from,j]);
}
board.onpointerdown=e=>{
  const key=e.target.closest('[data-port]')?.dataset.port;
  if(probing) {
    const id=e.target.closest('[data-id]')?.dataset.id;
    const map=new Map(); netlist(map);
    const prefix=$('instance').value?$('instance').value+'.':'';
    const label=key?'V('+map.get(key)+')':id?.startsWith('A')?'I('+prefix+'x'+id+'.rout)':'I('+prefix+id+')';
    const index=result?.head.findIndex(n=>[label,label+'_mag'].some(s=>s.toLowerCase()===n.toLowerCase()));
    setProbe(false);props();
    if(!(index>0)||$('trace').hidden){$('tip').textContent='解析後に接地以外の端子か、電流列のある部品を選択してください。';return;}
    $('trace').value=String(index);$('view').value='time';chooseView();
    return;
  }
  if(key) {
    if (start) {
      if(start!==key && !wires.some(w=>w.includes(start)&&w.includes(key))) {const from=start;remember(); wires.push([from,key]);}
      start=null;
    } else start=key;
  } else {
    const wire=e.target.dataset.wire;
    if(wire!==undefined&&start){
      branch(e,Number(wire));start=null;update();return;
    }
    start=null;
    const id=e.target.closest('[data-id]')?.dataset.id;
    const pos=position(e);
    if(id && id[0]!=='P' && (e.shiftKey||e.ctrlKey||e.metaKey||$('multi').getAttribute('aria-pressed')==='true')){
      if(active()&&selected[0]!=='P')groupIds.add(selected);
      if(groupIds.has(id)){groupIds.delete(id);selected=[...groupIds].at(-1);}
      else {groupIds.add(id);selected=id;}
      update();return;
    }
    if(!groupIds.has(id))groupIds.clear();
    selected=wire!==undefined?Number(wire):id;
    if(active()){
      drag={pos,origin:chosen().map(p=>({p,x:p.x,y:p.y})),anchor:{...active()}};
    }else if(wire===undefined){
      drag={pan:true,pos};
    }
    if(drag)board.setPointerCapture(e.pointerId);
  }
  update();
};
board.onpointermove=e=>{
  if(!drag)return;
  const {x,y}=position(e);
  const dx=x-drag.pos.x,dy=y-drag.pos.y;
  if(drag.pan){
    const v=board.viewBox.baseVal;viewport(v.x-dx,v.y-dy,v.width);return;
  }
  if(!drag.moved){
    if(Math.hypot(dx,dy)<2)return;
    remember();drag.moved=true;
  }
  const snap=v=>$('snap').checked?Math.round(v/10)*10:Math.round(v);
  const a=drag.anchor;
  for(const item of drag.origin){
    item.p.x=item.x+snap(a.x+dx)-a.x;item.p.y=item.y+snap(a.y+dy)-a.y;
  }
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
    if(file.name.toLowerCase().endsWith('.json')){clipboard=null;restore(data);}
    else {tab('code');$('deck').value=data;}
    stale();
  } catch(err){fail(err.message);}
  e.target.value='';
};

const fmt=x=>Number.isFinite(x)?Number(x.toPrecision(5)).toString():String(x);
function resultView() {
  const {head,rows}=result;
  // Avoid drawing a path across distinct .step / .mc cases.
  const table=rows.length<=1 || rows.some(r=>r.some(x=>!Number.isFinite(x))) ||
    (!['time_s','frequency_Hz'].includes(head[0]) && !head[0].startsWith('sweep_'));
  $('table').hidden=!table;
  $('plot').style.display=table?'none':'block';
  $('probe').hidden=table;
  $('trace').hidden=table;
  $('mode').textContent=table?'計算結果':'選択点の値';
  if(table) {
    $('reading').textContent=rows.length===1?'1 点':rows.length+' 行';
    if(!rows.length){$('table').textContent='指定した範囲に有限の極・零点がありません。';return;}
    const records=rows.length===1?head.map((name,i)=>[name,rows[0][i]]):[head,...rows.slice(0,500)];
    $('table').innerHTML=records.map(r=>'<div>'+r.map(x=>'<span>'+esc(fmt(x))+'</span>').join('')+'</div>').join('');
    return;
  }
  const signals=head.map((name,i)=>new Option(name,i)).slice(1);
  const choice=head.findIndex(n=>/^V\(out\)(_mag)?$/i.test(n));
  $('trace').replaceChildren(...signals);
  $('trace').value=String(choice>0?choice:1);
  $('trace').disabled=false;
  result.lo=0;result.hi=rows.length-1;
  for(const id of ['cursor','cursorB']){
    $(id).min=0;$(id).max=result.hi;
    $(id).value=id==='cursor'?Math.floor(rows.length/4):result.hi;
  }
  controls();
}
function unit(label){
  if(label.endsWith('_deg'))return '°';
  if(label.startsWith('V('))return ' V';
  if(label.startsWith('I('))return ' A';
  return '';
}
function controls(){
  const {head}=result;
  const bode=head[0]==='frequency_Hz' && head.some(n=>n.endsWith('_mag'));
  $('plots').hidden=false;
  $('view').querySelector('[value="bode"]').disabled=!bode;
  $('view').value='time';
  chooseView();
}
function chooseView() {
  if(!result)return;
  const {head}=result;
  const mode=$('view').value;
  const col=Number($('trace').value);
  const ac=mode==='bode';
  const cols=head.flatMap((n,i)=>i>0&&(!ac||n.endsWith('_mag'))?[i]:[]);
  const out=ac?head.findIndex(n=>n===head[col]?.replace(/_(re|im|deg)$/,'_mag')):col;
  const item=i=>new Option(head[i].replace(/_mag$/,' '+(ac?'':'|·|')),i);
  $('trace').replaceChildren(...cols.map(item));
  $('trace').value=String(cols.includes(out)?out:cols[0]);
  const main=Number($('trace').value);
  const options=cols.filter(i=>i!==main&&(mode==='xy'||unit(head[i])===unit(head[main])));
  $('role').textContent=mode==='xy'?'X 軸':ac?'入力':'重ねる';
  const other=$('other').value;
  $('other').replaceChildren(...(mode==='time'?[new Option('なし','')]:mode==='xy'?[new Option(head[0],'0')]:[]),...options.map(item));
  const input=options.find(i=>/^V\(in\)(_mag)?$/i.test(head[i]));
  if(other && options.includes(+other))$('other').value=other;
  else if(input && mode!=='xy')$('other').value=String(input);
  if(ac && !options.length)$('other').add(new Option('単位入力','0'));
  plot();
}

function graph(target,xs,ys,extra,axis,log){
  const phase=target===$('phase');
  const height=phase?163:211;
  const base=height+29;
  let lo=Infinity,hi=-Infinity,bottom=Infinity,top=-Infinity;
  for(let i=0;i<ys.length;i++){
    lo=Math.min(lo,xs[i]);hi=Math.max(hi,xs[i]);
    bottom=Math.min(bottom,ys[i],extra?.[i]??Infinity);
    top=Math.max(top,ys[i],extra?.[i]??-Infinity);
  }
  if(top-bottom<1e-12*Math.max(1,Math.abs(top))){bottom-=1;top+=1;}
  const x=i=>92+422*(xs[i]-lo)/(hi-lo||1);
  const y=value=>base-height*(value-bottom)/(top-bottom);
  const tick=v=>Number(v.toPrecision(3));
  let grid='';
  for(let j=0;j<=4;j++){
    const px=92+422*j/4, py=base-height*j/4, h=lo+j*(hi-lo)/4;
    const label=log?10**h:h;
    grid+='<path stroke="#e2eae6" d="M92 '+py+'H514M'+px+' 29V'+base+'"/>'+
      '<text x="82" y="'+(py+5)+'" text-anchor="end">'+tick(bottom+(top-bottom)*j/4)+'</text>'+
      '<text x="'+px+'" y="'+(base+23)+'" text-anchor="middle">'+tick(label)+'</text>';
  }
  const curve=(values,color)=>'<polyline fill="none" stroke="'+color+'" stroke-width="2.8" stroke-linejoin="round" points="'+values.map((v,i)=>x(i)+','+y(v)).join(' ')+'"/>';
  target.innerHTML=grid+'<text x="300" y="'+(base+48)+'" text-anchor="middle">'+esc(axis)+(log?' · log':'')+'</text>'+
    (extra?curve(extra,'#c16a1a'):'')+curve(ys,'#007464')+
    '<path stroke="#694794" stroke-dasharray="5 3" class="guideB"/><circle class="pointB" fill="#694794" r="5" stroke="white" stroke-width="2"/>'+
    '<path stroke="#007464" stroke-dasharray="4 4" class="guide"/><circle class="pointA"  fill="#007464" r="5" stroke="white" stroke-width="2"/>';
  return (i,j)=>{
    target.querySelector('.guideB').setAttribute('d','M'+x(j)+' 29V'+base);
    target.querySelector('.pointB').setAttribute('cx',x(j));
    target.querySelector('.pointB').setAttribute('cy',y(ys[j]));
    target.querySelector('.guide').setAttribute('d','M'+x(i)+' 29V'+base);
    target.querySelector('.pointA').setAttribute('cx',x(i));
    target.querySelector('.pointA').setAttribute('cy',y(ys[i]));
  };
}
// Integrate the square of the linear interpolant, including nonuniform timesteps.
function timeStats(rows,ys,a,b,suffix){
  const duration=rows[b][0]-rows[a][0];
  if(!(duration>0))return [];
  let area=0,min=ys[a],max=ys[a];
  for(let k=a+1;k<=b;k++){
    const u=ys[k-1],v=ys[k],dt=rows[k][0]-rows[k-1][0];
    if(dt<0)return [];
    area+=dt*(u*u+u*v+v*v)/3;
    min=Math.min(min,v);max=Math.max(max,v);
  }
  const stats=['RMS '+fmt(Math.sqrt(area/duration))+suffix];
  const mid=(min+max)/2;
  let first,last,count=0;
  for(let k=a+1;k<=b;k++){
    if(ys[k-1]<=mid && ys[k]>mid){
      const t=rows[k-1][0]+(mid-ys[k-1])/(ys[k]-ys[k-1])*(rows[k][0]-rows[k-1][0]);
      if(!count)first=t;
      last=t;count++;
    }
  }
  if(count>1&&last>first)stats.push('推定 '+fmt((count-1)/(last-first))+' Hz');
  return stats;
}
function range(all){
  const a=+$('cursor').value,b=+$('cursorB').value;
  result.lo=all?0:Math.min(a,b);
  result.hi=all?result.rows.length-1:Math.max(a,b);
  for(const id of ['cursor','cursorB']){
    $(id).min=result.lo;$(id).max=result.hi;
  }
  plot();
}
$('zoomRange').onclick=()=>range(false);
$('zoomAll').onclick=()=>range(true);
function plot(){
  const {head,lo,hi}=result;
  const rows=result.rows.slice(lo,hi+1);
  $('zoomAll').disabled=lo===0&&hi===result.rows.length-1;
  const mode=$('view').value;
  const col=Number($('trace').value);
  const other=Number($('other').value);
  const bode=mode==='bode';
  const horizontal=mode==='xy'?other:0;
  const axis=horizontal?head[horizontal]:head[0]==='time_s'?'時間 (s)':head[0]==='frequency_Hz'?'周波数 (Hz)':head[0];
  const log=horizontal===0 && head[0]==='frequency_Hz' && rows[0][0]>0;
  const xs=rows.map(r=>log?Math.log10(r[horizontal]):r[horizontal]);
  const title=bode?head[col].replace('_mag','')+' / '+(other?head[other].replace('_mag',''):'1'):head[col];
  $('mode').textContent=bode?'A の利得':'A の値';
  $('phase').toggleAttribute('hidden',!bode);
  $('plot').style.display='block';$('probe').hidden=false;
  if(bode && rows.some(r=>r[col]<=0 || (other&&r[other]<=0))) {
    $('legend').textContent='振幅が 0 の点が含まれるため dB で表示できません。';
    $('phase').setAttribute('hidden','');$('probe').hidden=true;
    $('plot').style.display='none';$('reading').textContent='—';return;
  }
  const ys=rows.map(r=>bode?20*(Math.log10(r[col])-Math.log10(other?r[other]:1)):r[col]);
  const extra=mode==='time' && other?rows.map(r=>r[other]):null;
  const phase=bode?rows.map(r=>((r[col+1]-(other?r[other+1]:0)+540)%360)-180):null;
  const movePrimary=graph($('plot'),xs,ys,extra,axis,log);
  const movePhase=bode?graph($('phase'),xs,phase,null,'位相差 (°) · 周波数 (Hz)',log):null;
  function move(){
    const i=Number($('cursor').value)-lo,j=Number($('cursorB').value)-lo;
    const time=head[0]==='time_s',freq=head[0]==='frequency_Hz';
    const yUnit=bode?' dB':unit(head[col]),xUnit=time?' s':freq?' Hz':'';
    const coord=k=>horizontal?head[horizontal]+' = '+fmt(xs[k])+unit(head[horizontal]):fmt(rows[k][0])+xUnit;
    $('coord').textContent=coord(i);
    $('coordB').textContent=coord(j)+' · '+fmt(ys[j])+yUnit;
    $('reading').textContent=fmt(ys[i])+yUnit;
    const stats=[(time?'Δt':freq?'Δf':'Δ掃引')+' '+fmt(rows[j][0]-rows[i][0])+xUnit,
      'ΔY '+fmt(ys[j]-ys[i])+yUnit];
    if(time)stats.push(...timeStats(rows,ys,Math.min(i,j),Math.max(i,j),yUnit));
    $('measure').textContent=stats.join('　');
    $('zoomRange').disabled=i===j;
    $('legend').innerHTML='<span>'+esc(title)+'</span>'+(extra?'<span>'+esc(head[other])+'　'+fmt(extra[i])+unit(head[other])+'</span>':'')+
      (phase?'<b>位相差　'+fmt(phase[i])+'°</b>':'');
    movePrimary(i,j);if(movePhase)movePhase(i,j);
  }
  $('cursor').oninput=$('cursorB').oninput=move;move();
}
$('trace').onchange=$('view').onchange=chooseView;
$('other').onchange=plot;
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
  setProbe(false);result=null;
  let text;
  try{text=mode==='diagram'?netlist():$('deck').value;}catch(err){fail(err.message);return;}
  $('status').className='';$('status').textContent='Shiki で解析中…';
  $('run').textContent='■　中止';$('csv').disabled=true;
  $('legend').textContent='';$('other').replaceChildren();$('plots').hidden=true;$('phase').setAttribute('hidden','');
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
    resultView();
    $('status').textContent='解析完了　·　'+rows.length+' 行　/　'+head.length+' 列'+(rows.length>500&&!$('table').hidden?'　先頭 500 行を表示':'');
  };
  worker.postMessage({text,wave:mode==='code' && $('wave').checked});
}
$('run').onclick=run;
example('rc');
run();
