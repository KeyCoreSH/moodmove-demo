'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const icon = name => `<i><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icones[name]}</svg></i>`;
window.iconForAtlas=icon;
$$('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));

const axes = ['x','y','z'];
const colors = ['#7142E8','#2F88F3','#187351'];
const clock = new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
const number = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
const fmt = n=>number.format(n);
const samples=[], entries=[];
let mode='starting', stopped=false, missing=false, loading=false, generation=0;
let sensor='accel',seconds=60,inspect=null,chart,historyView=false,last=null;
const plot=$('#plot');
const actions = [
  ['giros_cw','Giro à direita','RotateCw','rot'],
  ['giros_ccw','Giro à esquerda','RotateCcw','rot'],
  ['encoder_clicks','Clique no seletor','CircleDot','btn'],
  ['clicks','Botão externo','Fingerprint','btn ext']
];
function record(t,label,detail,symbol,category='system'){
  entries.unshift({t,label,detail,symbol,category});
  if(entries.length>200) entries.pop();
}
function renderEvents(){
  const filter=historyView?$('#filter').value:'all';
  const rows=entries.filter(e=>filter==='all'||e.category.split(' ').includes(filter)).slice(0,historyView?200:3);
  $('#entries').innerHTML=rows.map(e=>`<div class="entry ${e.category}">${icon(e.symbol)}<strong>${e.label}</strong><span>${e.detail}</span><time>${clock.format(e.t)}</time></div>`).join('')||
    '<p class="empty">Nenhuma interação para mostrar.</p>';
}

function setPage(){
  const [route]=location.hash.slice(1).split('/');
  const page=['monitor','historico','explorar'].includes(route)?route:'inicio';
  const home=page==='inicio';
  const exploring=page==='explorar';
  const pageChange=document.body.dataset.page!==page;
  document.body.dataset.page=page;
  if($('#viewer').open)$('#viewer').close();
  if($('#dialog').open)$('#dialog').close();
  $('#inicio').hidden=!home;
  $('header').hidden=$('main').hidden=home;
  $('#telemetry').hidden=$('#mode').hidden=exploring||home;
  $('#explorer').hidden=$('#share').hidden=!exploring;
  historyView=page==='historico';
  $('#monitor').hidden=historyView;
  $('#filters').hidden=!historyView;
  $('#logTitle').textContent=historyView?'Histórico de interações':'Interações recentes';
  $('#viewAll').innerHTML=historyView?icon('ArrowLeft')+'Voltar ao painel':'Ver histórico'+icon('ArrowRight');
  $$('nav [data-page]').forEach(btn=>btn.dataset.page===page?
    btn.setAttribute('aria-current','page'):btn.removeAttribute('aria-current'));
  if(home)window.site?.show(route);
  else window.site?.hide();
  if(page==='monitor')window.initMonitor?.();
  if(exploring)window.atlas?.show();
  else{
    document.title=home?'MoodMove · Seu ritmo, nas suas mãos.':historyView?'MoodMove · Histórico':'MoodMove · Simulador 3D';
    window.atlas?.hide();
    if(!home)render();
  }
  if(pageChange&&!home)window.scrollTo(0,0);
}
window.addEventListener('hashchange',setPage);
$$('nav [data-page]').forEach(btn=>btn.onclick=()=>{if(!btn.hasAttribute('aria-current')) location.hash=btn.dataset.page});
$('#viewAll').onclick=()=>{location.hash=historyView?'monitor':'historico'};
$('#openParts').onclick=()=>{location.hash='explorar/eletronico/explodida'};
$('#filter').onchange=renderEvents;

function validIMU(d){
  return d && (d.temperature!==0 || axes.some(a=>d.accel[a]!==0 || d.gyro[a]!==0));
}
function render(){
  if($('#telemetry').hidden)return;
  const virtual=mode==='demo';
  const current=missing?null:last;
  const stamp=last?clock.format(last.t):'Sem leituras';
  $('#mode').innerHTML=virtual?icon('FlaskConical')+'Dados simulados':icon('Wifi')+'Bancada local';
  $('#caption').textContent=(virtual?'Simulador 3D':'Bancada local')+' · ESP32-C3 · '+stamp;
  const hint=$('#modelHint span');
  if(hint) hint.textContent='Arraste para girar'+(virtual&&!stopped?' · Toque nos botões':'');
  $('#note').textContent=virtual?'Demonstração conceitual. Dados fictícios.':'Dados da placa local. A temperatura é interna ao sensor.';
  $('#controls').hidden=!virtual;
  $('#hardware').hidden=virtual;
  $('#shakeFilter').hidden=!virtual;
  const status=stopped?'Pausado':missing?'Sem sinal':!last?'Conectando':virtual?'Em simulação':'Ao vivo';
  $('#state').className='state'+(stopped||missing||!last?' wait':'');
  if($('#state').textContent!==status) $('#state').textContent=status;
  $('#warning').hidden=!(missing || current&&!validIMU(current));
  $('#warning').textContent=missing?'Sem resposta da bancada. As leituras estão indisponíveis. Confira a conexão e o servidor local.':
    'O MPU-6050 devolveu apenas zeros. Verifique o sensor. Os contadores continuam disponíveis.';
  $('#pause').disabled=mode==='starting';
  $('#export').disabled=!last;
  $('#pause').innerHTML=stopped?icon('Play')+'Retomar':icon('Pause')+'Pausar';
  $$('#controls button').forEach(b=>b.disabled=stopped);
  $('#auto').setAttribute('aria-pressed',demo.auto);
  $('#manual').setAttribute('aria-pressed',!demo.auto);
  $('#turns').textContent=current?fmt(current.giros_ccw+current.giros_cw):'—';
  $('#dirs').textContent=current?`${fmt(current.giros_ccw)} esq. · ${fmt(current.giros_cw)} dir.`:'Sem leitura';
  $('#press').textContent=current?fmt(current.encoder_clicks):'—';
  $('#button').textContent=current?fmt(current.clicks):'—';
  $('#temp').textContent=validIMU(current)?fmt(current.temperature)+' °C':'—';
  $('#last').textContent=missing?'Histórico até a última leitura':stopped?'Leitura em pausa':virtual?'Amostras simuladas':'Consulta a cada 1 s';
  renderEvents();draw();
}
function accept(d,t,action){
  if(missing) record(t,'Sinal retomado','Conexão com a bancada','Wifi');
  if(last && !missing) {
    if(actions.some(([key])=>d[key]<last[key])) record(t,'Contador reiniciado','Nova referência para os pulsos','RefreshCw');
    else for(const [key,title,symbol,category] of actions){
      const delta=d[key]-last[key];
      const unit=category==='rot'?'pulso':'clique';
      if(delta>0){
        record(t,title,'+'+fmt(delta)+' '+unit+(delta===1?'':'s'),symbol,category);
        const gesture={giros_cw:'cw',giros_ccw:'ccw',encoder_clicks:'press',clicks:'button'}[key];
        if(action!=='init') window.mood3D?.act(gesture,delta);
      }
    }
  }
  if(action==='shake'){
    record(t,'Agitação simulada','Movimento nos três eixos','Vibrate','motion');
    window.mood3D?.act('shake');
  }
  if(!last) record(t,'Sessão iniciada',mode==='demo'?'Dados simulados':'Leitura local','Radio');
  last={...d,t};
  missing=false;
  samples.push(last);
  if(samples.length>3600)samples.shift();
}
function simulate(action){
  if(stopped||mode!=='demo') return;
  accept(demo.next(action),Date.now(),action);
  render();
}
$$('[data-action]').forEach(btn=>btn.onclick=()=>simulate(btn.dataset.action));
function changeMode(auto){
  if(stopped||mode!=='demo'||auto===demo.auto)return;
  demo.setAuto(auto);
  record(Date.now(),auto?'Modo automático':'Modo manual',auto?'Gestos simulados':'Somente suas ações','Hand');
  render();
}
// A vitrine só envia comandos à simulação. Leituras reais e pausas ficam intactas.
window.gestoSite=action=>{
  if(mode!=='demo'||stopped)return false;
  changeMode(false);
  simulate(action);
  return true;
};
window.previaSite=()=>mode==='demo'?samples.slice(-160):[];
$('#auto').onclick=()=>changeMode(true);
$('#manual').onclick=()=>changeMode(false);
$('#zero').onclick=()=>{
  if(stopped||mode!=='demo')return;
  samples.length=entries.length=0;
  inspect=last=null;
  window.mood3D?.zero();
  accept(demo.reset(),Date.now());
  render();
};
function startDemo(){
  mode='demo';
  const t=Date.now();
  for(let i=300;i>=0;i--)accept(demo.next(),t-i*1000,'init');
  window.mood3D?.zero();
  render();
}
function poll(){
  if(stopped || loading) return;
  if(mode==='demo') return simulate();
}
$('#pause').onclick=()=>{
  stopped=!stopped;
  generation++;
  record(Date.now(),stopped?'Leitura pausada':'Leitura retomada','Sessão local',stopped?'Pause':'Play');
  render();
  if(!stopped)poll();
};

function draw(){
  if(historyView||$('#telemetry').hidden)return;
  const W=plot.clientWidth,H=plot.clientHeight;
  if(W<140||H<80)return;
  const left=W<500?43:53, width=W-left-10, top=13, height=H-top-31;
  const end=last?.t??Date.now(), start=end-seconds*1000;
  const data=samples.filter(d=>d.t>=start);
  const values=data.filter(validIMU).flatMap(d=>axes.map(a=>d[sensor][a]));
  const span=Math.max(2000,...values.map(Math.abs));
  const step=Math.ceil(span/2000)*1000;
  const x=t=>left+width*(t-start)/(end-start), y=v=>top+height*(.5-v/(4*step));
  const tickCount=width<265?2:width<495?3:6;
  let svg='';
  for(let n=-2;n<=2;n++){
    const pos=y(n*step);
    svg+=`<text x="${left-9}" y="${pos+4}" text-anchor="end">${n?fmt(n*step/1000)+'k':'0'}</text>
      <line x1="${left}" x2="${W-9}" y1="${pos}" y2="${pos}" stroke="#DEE1EA" stroke-dasharray="${n?'3 4':'none'}"/>`;
  }
  for(let n=0;n<=tickCount;n++){
    const t=start+(end-start)*n/tickCount;
    svg+=`<text x="${x(t)}" y="${H-5}" text-anchor="${n===0?'start':n===tickCount?'end':'middle'}">${clock.format(t)}</text>`;
  }
  axes.forEach((axis,i)=>{
    let path='',prev;
    data.forEach(d=>{
      if(!validIMU(d)){prev=null;return}
      path+=(prev && d.t-prev.t<2500?'L':'M')+x(d.t).toFixed(1)+' '+y(d[sensor][axis]).toFixed(1);
      prev=d;
    });
    svg+=`<path d="${path}" fill="none" stroke="${colors[i]}" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.3"/>`;
    if(validIMU(last)&&!missing)svg+=`<circle cx="${x(end)}" cy="${y(last[sensor][axis])}" r="4" fill="${colors[i]}" stroke="white" stroke-width="1.6"/>`;
  });
  if(!values.length)svg+=`<text x="${W/2}" y="${H/2-12}" text-anchor="middle">Sem leituras válidas</text>`;
  $('#graph').innerHTML=svg;
  chart={data,x,start,end,width,left};
  plot.setAttribute('aria-valuemax',Math.max(data.length-1,0));
  showTip();
}
$('#legend').innerHTML=axes.map((a,i)=>`<span style="--axis:${colors[i]}">Eixo ${a.toUpperCase()}</span>`).join('');
function showTip(){
  const tip=$('#tip');
  if(!chart?.data.length){tip.hidden=true;return}
  const {data,x}=chart;
  const index=Math.max(0,Math.min(data.length-1,inspect??data.length-1)), d=data[index];
  const label=validIMU(d)?axes.map(a=>a.toUpperCase()+' '+fmt(d[sensor][a])).join(' · '):'Sensor indisponível';
  plot.setAttribute('aria-valuenow',index);
  plot.setAttribute('aria-valuetext',clock.format(d.t)+' · '+label);
  tip.hidden=inspect===null;
  if(tip.hidden) return;
  tip.innerHTML=`<div>${clock.format(d.t)}<br>${label}</div>`;
  tip.style.left=x(d.t)+'px';
  const box=tip.firstElementChild;
  box.style.left=Math.max(0,Math.min(plot.clientWidth-box.offsetWidth,x(d.t)-box.offsetWidth/2))-x(d.t)+'px';
}
plot.onpointermove=e=>{
  if(!chart?.data.length)return;
  const pixel=e.clientX-plot.getBoundingClientRect().left;
  inspect=chart.data.reduce((best,d,i,list)=>Math.abs(chart.x(d.t)-pixel)<Math.abs(chart.x(list[best].t)-pixel)?i:best,0);
  showTip();
};
plot.onpointerdown=plot.onpointermove;
plot.onpointerleave=plot.onblur=()=>{inspect=null;showTip()};
plot.onkeydown=e=>{
  const n=chart?.data.length-1;
  const keys={ArrowLeft:(inspect??n)-1,ArrowRight:(inspect??n)+1,Home:0,End:n};
  if(e.key in keys){e.preventDefault();inspect=Math.max(0,Math.min(n,keys[e.key]));showTip()}
};
$$('[data-sensor]').forEach(btn=>btn.onclick=()=>{
  sensor=btn.dataset.sensor;
  $$('[data-sensor]').forEach(b=>b.setAttribute('aria-pressed',b===btn));
  inspect=null;draw();
});
$('#period').onchange=e=>{seconds=Number(e.target.value);inspect=null;draw()};
$('#export').onclick=()=>{
  const lines=['instante_utc,origem,giros_cw,giros_ccw,giros_totais,encoder_clicks,clicks,temperature,ax,ay,az,gx,gy,gz,imu_valida'];
  for(const d of samples)lines.push([new Date(d.t).toISOString(),mode,d.giros_cw,d.giros_ccw,d.giros_totais,d.encoder_clicks,d.clicks,d.temperature,...axes.map(a=>d.accel[a]),...axes.map(a=>d.gyro[a]),Number(validIMU(d))].join(','));
  const link=document.createElement('a');
  link.download='MoodMove_'+mode+'_'+new Date().toISOString().slice(0,10)+'.csv';
  link.href=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),2000);
};
function explain(hardware){
  $('#dialogTitle').textContent=hardware?'Dispositivo MoodMove':'Como ler o painel';
  $('#dialogBody').innerHTML=hardware?
    '<p>O ESP32-C3 registra os pulsos do seletor, os cliques e as leituras do MPU-6050. O modelo mostrado é uma proposta de carcaça.</p><p>O botão externo e o clique no seletor são independentes. A temperatura vem do sensor dentro do aparelho.</p>':
    '<p>Os giros somam os pulsos nos dois sentidos. Cada pressão no seletor ou no botão externo tem seu próprio contador.</p><p>O gráfico mostra os três eixos em unidades brutas. Use as setas sobre o gráfico para explorar as amostras. As interrupções de sinal deixam lacunas.</p><p>O CSV inclui até 3.600 amostras desta sessão. A demonstração começa com cinco minutos fictícios. Os eventos ficam na memória desta página.</p><p>Movimento e cliques não determinam o estado emocional da pessoa.</p>';
  if(hardware) $('#dialogBody').prepend($('.visual img').cloneNode());
  else if(mode==='demo') $('#dialogBody').insertAdjacentHTML('afterbegin','<p>Em <b>Manual</b>, só os seus gestos acionam o aparelho. Use <b>Zerar</b> para limpar o histórico e os contadores desta simulação.</p><p>Em 3D, arraste a carcaça para ver o outro lado. Deslize sobre o seletor para a esquerda ou a direita. Toque nele ou no botão verde para clicar. Use <b>Vista explodida</b> para ver o interior.</p>');
  $('#dialog').showModal();
}
$('#about').onclick=()=>explain(true);
$('#help').onclick=()=>{
  if($('#explorer').hidden)return explain(false);
  $('#dialogTitle').textContent='Explorar o dispositivo';
  $('#dialogBody').innerHTML='<p><b>Mecânico</b> mostra as sete peças do protótipo para impressão. <b>Eletrônico</b> mostra uma proposta com placa e sensores.</p><p>Toque numa peça, legenda ou linha da lista. Use as setas ao lado da ficha para percorrer as peças e <b>Isolar peça</b> para inspecionar um detalhe.</p><p>Arraste o desenho para girar. Com o desenho em foco, use as setas para girar e Home para restaurar. Use a barra de separação para abrir ou fechar o conjunto. Esc sai da vista ampliada ou do isolamento.</p><p>Na versão mecânica, o botão de régua <b>Cotas</b> mostra as dimensões em milímetros. Selecione a vista superior, frontal, lateral ou inferior.</p><p>Em aparelhos sem WebGL 2, o desenho esquemático continua navegável pelos números e pela lista.</p>';
  $('#dialog').showModal();
};
$('#close').onclick=()=>$('#dialog').close();
new ResizeObserver(draw).observe(plot);
setPage();
if(location.protocol==='file:' || document.body.hasAttribute('data-demo')) startDemo();
else poll();
setInterval(poll,1000);
