const fs=require('fs');
const html=fs.readFileSync(process.argv[2]||require("path").join(__dirname,"..","public","index.html"),"utf8");
const src=html.split('/*CORE-START*/')[1].split('/*CORE-END*/')[0];
const m={exports:{}};new Function('module',src)(m);const C=m.exports;
let fails=0;const ok=(c,msg)=>{if(!c){fails++;console.log('FAIL',msg)}};
function mk(nv,opts={}){
  const d=C.empty();
  for(let i=0;i<nv;i++)d.volunteers.push({id:'v'+i,name:'Vol '+i,active:true});
  d.roles=[{id:'r1',name:'Recepção',team:'geral',qty:2},{id:'r2',name:'Kids',team:'geral',qty:1},{id:'m1',name:'Projeção',team:'midia',qty:1}];
  d.events=[{id:'e1',title:'Domingo',date:'2026-11-01',time:'19:00',weekly:true,skip:[],over:{}},
            {id:'e2',title:'Quarta',date:'2026-11-04',time:'19:30',weekly:true,skip:[],over:{}}];
  return d;
}
// ocorrências
let d=mk(10);let occ=C.occurrences(d,'2026-12');
ok(occ.length===9,'dez 2026: 4 domingos + 5 quartas = 9, got '+occ.length);
ok(occ.every((o,i)=>i===0||occ[i-1].dt<=o.dt),'ordenado');
d.events[0].skip=['2026-12-06'];ok(C.occurrences(d,'2026-12').length===8,'skip');d.events[0].skip=[];
d.events.push({id:'e3',title:'Especial',date:'2026-12-25',time:'20:00',weekly:false});
ok(C.occurrences(d,'2026-12').length===10,'evento avulso');ok(C.occurrences(d,'2027-01').every(o=>o.eventId!=='e3'),'avulso só no mês');
d.events.pop();
ok(C.occurrences(d,'2026-10').length===0,'antes do início não repete');
// geração: muita gente disponível → sem seguidos, sem vagas abertas, 1 equipe por culto
let worstSpread=0;
for(let t=0;t<3000;t++){
  d=mk(12);d.avail['2026-12']={};occ=C.occurrences(d,'2026-12');
  d.volunteers.forEach((v,i)=>d.avail['2026-12'][v.id]={days:occ.map(o=>o.key),midia:i<4});
  d.months['2026-12']={schedule:C.generate(d,'2026-12')};
  const al=C.alerts(d,'2026-12');ok(al.length===0,'sem alertas c/ 12 disponíveis: '+JSON.stringify(al.map(C.alertText)));
  const s=d.months['2026-12'].schedule;
  occ.forEach(o=>{const ids=[].concat(...Object.values(s.slots[o.key]));ok(new Set(ids).size===ids.length,'sem duplicado no culto');
    ok(s.slots[o.key].m1.every(v=>d.avail['2026-12'][v].midia),'mídia só quem marcou')});
  const cs=d.volunteers.map(v=>C.countIn(s,occ,v.id));worstSpread=Math.max(worstSpread,Math.max(...cs)-Math.min(...cs));
}
console.log('diferença máx. de serviços entre voluntários (12 pessoas, 36 vagas):',worstSpread);
// pouca gente: repete e avisa; ninguém → vaga aberta
d=mk(4);d.avail['2026-12']={};occ=C.occurrences(d,'2026-12');
d.volunteers.forEach((v,i)=>d.avail['2026-12'][v.id]={days:occ.map(o=>o.key),midia:i===0});
d.months['2026-12']={schedule:C.generate(d,'2026-12')};
let al=C.alerts(d,'2026-12');
ok(al.some(a=>a.type==='seguido'),'pouca gente gera alerta de seguido');ok(!al.some(a=>a.type==='aberta'),'4 pessoas p/ 4 vagas: nada aberto');
d=mk(2);d.avail['2026-12']={};d.volunteers.forEach(v=>d.avail['2026-12'][v.id]={days:occ.map(o=>o.key),midia:false});
d.months['2026-12']={schedule:C.generate(d,'2026-12')};al=C.alerts(d,'2026-12');
ok(al.filter(a=>a.type==='aberta').length===9*2,'2 pessoas: 2 vagas abertas por culto, got '+al.filter(a=>a.type==='aberta').length);
// só disponíveis são escalados
d=mk(10);d.avail['2026-12']={};d.volunteers.forEach((v,i)=>d.avail['2026-12'][v.id]={days:occ.filter((o,j)=>(i+j)%2===0).map(o=>o.key),midia:i<3});
d.months['2026-12']={schedule:C.generate(d,'2026-12')};
ok(!C.alerts(d,'2026-12').some(a=>a.type==='indisp'),'ninguém escalado em dia não marcado');
// virada de mês: último culto de nov conta como anterior
d=mk(6);d.avail['2026-11']={};d.avail['2026-12']={};const on=C.occurrences(d,'2026-11');
d.volunteers.forEach(v=>{d.avail['2026-11'][v.id]={days:on.map(o=>o.key),midia:true};d.avail['2026-12'][v.id]={days:occ.map(o=>o.key),midia:true}});
d.months['2026-11']={schedule:C.generate(d,'2026-11')};
// troca
d=mk(8);d.avail['2026-12']={};d.volunteers.forEach(v=>d.avail['2026-12'][v.id]={days:occ.map(o=>o.key),midia:true});
d.months['2026-12']={schedule:C.generate(d,'2026-12')};
let s=d.months['2026-12'].schedule,o=occ[4],who=s.slots[o.key].r1[0];
let r=C.requestSwap(d,'2026-12',o.key,'r1',who,o.dt-4*C.DIA);
ok(r.ok&&r.sub&&r.sub.id!==who,'troca ok');ok(!C.assigned(s,o.key).has(who),'quem pediu saiu');
ok(new Set([].concat(...Object.values(s.slots[o.key]))).size===4,'sem duplicado após troca');
ok(!d.avail['2026-12'][who].days.includes(o.key),'dia removido da disponibilidade');ok(d.log[0].text.includes('sai'),'log da troca: '+d.log[0].text);
who=s.slots[o.key].r2[0];r=C.requestSwap(d,'2026-12',o.key,'r2',who,o.dt-2*C.DIA);ok(!r.ok,'menos de 3 dias bloqueia');ok(C.assigned(s,o.key).has(who),'nada mudou');
r=C.requestSwap(d,'2026-12',o.key,'r2',who,o.dt-3*C.DIA);ok(r.ok,'exatamente 3 dias permite');
// troca sem substituto
d=mk(4);d.avail['2026-12']={};d.volunteers.forEach(v=>d.avail['2026-12'][v.id]={days:occ.map(o=>o.key),midia:true});
d.months['2026-12']={schedule:C.generate(d,'2026-12')};s=d.months['2026-12'].schedule;who=s.slots[o.key].r1[0];
r=C.requestSwap(d,'2026-12',o.key,'r1',who,o.dt-5*C.DIA);ok(r.ok&&!r.sub&&s.slots[o.key].r1[0]===null,'sem substituto: vaga aberta');
// login (fichas: o banco guarda só o hash de "nome|dígitos", nunca os dígitos)
function achar(vols,dig,nome,d4){const t=C.loginToken(nome,d4);if(t.error)return {error:t.error};const ids=C.loginIndex(vols,dig)[t.token]||[];
  return ids.length===1?{id:ids[0]}:{error:ids.length?'ambíguo':'não achou',ids:ids}}
{const vs=[{id:'a',name:'João Silva',active:true},{id:'b',name:'João Souza',active:true},{id:'c',name:'Ana',active:false}],dg={a:'1111',b:'2222',c:'3333'};
ok(achar(vs,dg,' joao  SILVA ','1111').id==='a','acento/caixa');ok(achar(vs,dg,'joão','2222').id==='b','primeiro nome + dígitos');
ok(achar(vs,dg,'joao silva','2222').error,'dígitos errados');ok(achar(vs,dg,'Maria','1111').error,'não cadastrado');ok(achar(vs,dg,'ana','3333').error,'inativo');
ok(achar(vs,dg,'joao','111').error,'3 dígitos');
ok(!JSON.stringify(C.loginIndex(vs,dg)).includes('Silva'),'fichas usam nome normalizado');
const v2=[{id:'x',name:'Ana Souza',active:true},{id:'y',name:'Ana Lima',active:true}];
ok(achar(v2,{x:'5555',y:'5555'},'ana','5555').ids.length===2,'mesmo primeiro nome e dígitos: ambíguo');
ok(achar(v2,{x:'5555',y:'5555'},'ana lima','5555').id==='y','nome completo desfaz a ambiguidade');
ok(C.loginTokens({name:'Ana'},'12').length===0,'sem 4 dígitos não gera ficha');}
// override + sync
d=mk(10);d.avail['2026-12']={};d.volunteers.forEach(v=>d.avail['2026-12'][v.id]={days:occ.map(o=>o.key),midia:true});
d.events[0].over={'2026-12-20':{r1:4,r2:0}};
d.months['2026-12']={schedule:C.generate(d,'2026-12')};s=d.months['2026-12'].schedule;
ok(s.slots['e1@2026-12-20'].r1.length===4&&s.slots['e1@2026-12-20'].r2.length===0,'override de vagas');
d.roles[1].qty=3;C.syncSchedule(d,'2026-12');ok(s.slots['e1@2026-12-13'].r2.length===3&&s.slots['e1@2026-12-13'].r2[2]===null,'sync adiciona vagas abertas');
// semana e texto
const now=new Date(2026,10,15,12).getTime();const w=C.weekRange(now);
ok(new Date(w.ini).getDate()===9&&new Date(w.fim).getDate()===16,'semana seg 9 a dom 15');
const txt=C.zapText(d,[{month:'2026-12',occ:occ[0]}],'Teste');ok(txt.includes('• Recepção:')&&txt.includes('_Mídias_'),'texto zap');
console.log(txt);
{const vs=[{id:'a',name:'João Silva',nick:'Jota',active:true},{id:'b',name:'José Lima',nick:'jota',active:true}],dg={a:'1111',b:'2222'};
const k=(c,m)=>{if(!c){fails++;console.log('FAIL apelido',m)}};
k(achar(vs,dg,'JOTA','1111').id==='a','apelido+dígitos');k(achar(vs,dg,'jota','2222').id==='b','mesmo apelido, outros dígitos');
k(achar(vs,dg,'joão','1111').id==='a','primeiro nome');k(achar(vs,dg,'jota','9999').error,'dígitos errados');console.log('apelido ok')}
{
const d=C.empty();for(let i=0;i<10;i++)d.volunteers.push({id:'v'+i,name:'V'+i,active:true});
d.roles=[{id:'a',name:'Rec',team:'geral',qty:2},{id:'b',name:'Kids',team:'geral',qty:1},{id:'p',name:'Proj',team:'midia',qty:1}];
d.events=[{id:'e1',title:'D',date:'2026-11-01',time:'19:00',weekly:true},{id:'e2',title:'Q',date:'2026-11-04',time:'19:30',weekly:true}];
const occ=C.occurrences(d,'2026-12');d.avail['2026-12']={};d.volunteers.forEach((v,i)=>d.avail['2026-12'][v.id]={days:occ.map(o=>o.key),midia:i<3});
d.months['2026-12']={schedule:C.generate(d,'2026-12')};const s=d.months['2026-12'].schedule;
const k=(c,m)=>{if(!c){fails++;console.log('FAIL lider',m)}};
occ.forEach(o=>{const pool=new Set([].concat(...Object.values(s.slots[o.key])));k(s.leaders[o.key]==null||pool.has(s.leaders[o.key]),'líder faz parte da escala do culto '+o.date)});
let rep=0;for(let i=1;i<occ.length;i++)if(s.leaders[occ[i].key]&&s.leaders[occ[i].key]===s.leaders[occ[i-1].key])rep++;
k(rep===0,'líder não repete em cultos seguidos com pool>1, repetições='+rep);
// remover o líder de uma vaga -> validateLeaders deve trocar
const o=occ[2],lid=s.leaders[o.key],roleWithLid=Object.keys(s.slots[o.key]).find(r=>s.slots[o.key][r].includes(lid));
s.slots[o.key][roleWithLid]=s.slots[o.key][roleWithLid].map(x=>x===lid?null:x);
C.validateLeaders(d,'2026-12');
k(s.leaders[o.key]!==lid,'líder removido da escala é trocado');
k(new Set([].concat(...Object.values(s.slots[o.key]))).has(s.leaders[o.key])||s.leaders[o.key]===null,'novo líder ainda está na escala daquele culto');
// esvaziar um culto inteiro -> líder fica null
const o2=occ[5];Object.keys(s.slots[o2.key]).forEach(r=>s.slots[o2.key][r]=s.slots[o2.key][r].map(()=>null));
C.validateLeaders(d,'2026-12');k(s.leaders[o2.key]===null,'culto sem ninguém escalado fica sem líder');
// pickLeader isolado evita repetir o líder do culto anterior quando há opção
let okPick=true;for(let t=0;t<50;t++){const pl=C.pickLeader(d,'2026-12',occ[7].key);if(pl===s.leaders[occ[6].key])okPick=false}
k(okPick,'pickLeader evita repetir o anterior quando há alternativa');
console.log('lideranca ok');
}
// gravação do adm x troca simultânea: só a vaga mexida muda; o resto fica o do servidor
{
  const base={published:false,generatedAt:1,slots:{'e@1':{r1:['ana','bia'],r2:['caio']}},leaders:{'e@1':'ana'}};
  const servidor=JSON.parse(JSON.stringify(base));
  servidor.slots['e@1'].r1=['ana','eli'];
  servidor.slots['e@1'].r2=['gil'];
  servidor.published=true;
  const local=JSON.parse(JSON.stringify(base));
  local.slots['e@1'].r1=['dio','bia'];
  const k=(c,m)=>{if(!c){fails++;console.log('FAIL mesclar',m)}};
  const m=C.mesclarEscala(base,local,servidor);
  k(m&&m.slots['e@1'].r1[0]==='dio','vaga alterada pelo adm entra');
  k(m&&m.slots['e@1'].r1[1]==='eli','troca simultânea em outro índice da mesma função permanece');
  k(m&&m.slots['e@1'].r2[0]==='gil','troca em outra função permanece');
  k(m&&m.leaders['e@1']==='ana','líder intocado permanece');
  k(m&&m.published===true,'salvar uma vaga não despublica');
  const mesma=JSON.parse(JSON.stringify(base));
  mesma.slots['e@1'].r2=['eva'];
  k(C.mesclarEscala(base,mesma,servidor).slots['e@1'].r2[0]==='eva','a vaga que o adm alterou prevalece');
  const semDia=JSON.parse(JSON.stringify(base));
  delete semDia.slots['e@1'];delete semDia.leaders['e@1'];
  const m3=C.mesclarEscala(base,semDia,servidor);
  k(!m3.slots['e@1']&&!m3.leaders['e@1'],'dia removido pelo adm sai');
  const gerada=JSON.parse(JSON.stringify(local));
  const m4=C.mesclarEscala(null,gerada,servidor);
  k(m4.slots['e@1'].r1[0]==='dio'&&m4.slots['e@1'].r1[1]==='bia'&&m4.slots['e@1'].r2[0]==='caio','gerar substitui a escala inteira');
  const lid=JSON.parse(JSON.stringify(base));
  lid.leaders['e@1']='bia';
  const m7=C.mesclarEscala(base,lid,servidor);
  k(m7.leaders['e@1']==='bia'&&m7.slots['e@1'].r2[0]==='gil','troca de líder não apaga a troca de vaga');
  const srv2=JSON.parse(JSON.stringify(servidor));
  srv2.slots['e@2']={r1:['lia']};srv2.leaders['e@2']='lia';
  k(C.mesclarEscala(base,local,srv2).slots['e@2'].r1[0]==='lia','dia que só existe no servidor permanece');
  const maisVagas=JSON.parse(JSON.stringify(base));
  maisVagas.slots['e@1'].r1=['ana','bia',null];
  const m8=C.mesclarEscala(base,maisVagas,servidor);
  k(m8.slots['e@1'].r1.length===3&&m8.slots['e@1'].r1[1]==='eli'&&m8.slots['e@1'].r1[2]===null,'aumentar vagas mantém troca simultânea');
  console.log('mesclar escala ok');
}
console.log(fails?fails+' FALHAS':'TODOS OS TESTES PASSARAM');
process.exitCode=fails?1:0;
