/* ============================================================
   Escala de Voluntários
   Dados e login no Firebase. A lógica de escala é a mesma do Core acima.
   CONFIG_FIREBASE e ORGANIZACAO vêm do config.js (veja config.example.js).
   ============================================================ */

/* Tenta estas versões do SDK, em ordem, e usa a primeira que carregar. */
const VERSOES_SDK = ['13.1.0','12.17.1','12.7.0','11.10.0','10.14.1'];

var C = Core, FB = null, fs = null, auth = null;
var baseEscalas = {}; // mês -> escala vista por último, antes do ajuste do adm
var db = C.empty();
db.privado = {}; // id do voluntário -> 4 dígitos (só o adm carrega)
var ASSINATURA = ORGANIZACAO.ministerio+' · '+ORGANIZACAO.nome;
var ui = {view:(location.hash==='#adm'?'adm':'vol'),volId:null,volTab:'disp',draft:null,
  admin:null,admTab:'inicio',admModo:'entrar',semOff:0,month:C.monthKey(new Date()),
  err:'',pronto:false,falha:'',papel:null,ocupado:false,baseOk:false};
var assinaturas = [], assinaturasAdm = [], pend = null;

/* ---------- utilidades de tela ---------- */
var COROA='<svg class="coroa" viewBox="0 0 24 17" width="15" height="11" role="img" aria-label="Líder da noite"><path d="M2.3 15.4 0.4 4.2l6.7 4.2L12 1.3l4.9 7.1 6.7-4.2-1.9 11.2z" fill="#F2C94C"/></svg>';
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(id){return document.getElementById(id)}
function val(id){var e=$(id);return e?e.value.trim():''}
var tt;
function toast(m){var t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){t.classList.remove('on')},3000)}
function sairVolLocal(msg){
  ui.volId=null;ui.draft=null;lembrar('escala-vol',null);
  if(!ui.admin)desassinarBase();
  ui.err=msg||'';
}
function vol(id){return db.volunteers.filter(function(v){return v.id===id})[0]}
function role(id){return db.roles.filter(function(r){return r.id===id})[0]}
function openMonth(){
  var n=Date.now();
  return Object.keys(db.months).filter(function(k){return db.months[k].closesAt>n}).sort()[0]||null;
}
function lastOpened(){
  return Object.keys(db.months).filter(function(k){return db.months[k].openedAt}).sort().pop()||null;
}
function modal(html){$('modal').innerHTML=html?'<div class="fundo-modal" data-a="fecharFundo"><div class="modal" role="dialog" aria-modal="true">'+html+'</div></div>':''}
function confirmar(titulo,texto,acao,rotulo){
  modal('<h3>'+esc(titulo)+'</h3><p class="sub">'+esc(texto)+'</p><div class="grade2" style="margin-top:14px">'+
    '<button class="btn" data-a="fechar">Cancelar</button><button class="btn pri" data-a="'+acao+'">'+esc(rotulo||'Confirmar')+'</button></div>');
}
function copiar(txt){
  function fallback(){modal('<h3>Copie o texto</h3><p class="sub">Toque e segure para selecionar tudo.</p><textarea readonly>'+esc(txt)+'</textarea><button class="btn larga" style="margin-top:10px" data-a="fechar">Fechar</button>')}
  try{navigator.clipboard.writeText(txt).then(function(){toast('Copiado. Agora é só colar no WhatsApp.')},fallback)}catch(e){fallback()}
}
function lembrar(chave,valor){try{valor==null?localStorage.removeItem(chave):localStorage.setItem(chave,valor)}catch(e){}}
function lembrado(chave){try{return localStorage.getItem(chave)}catch(e){return null}}

/* ---------- gravação no Firestore ---------- */
function erroGravar(e){
  console.error(e);
  var m=String(e&&e.code||e&&e.message||e);
  if(m.indexOf('permission')>=0)toast('Sem permissão para esta alteração.');
  else if(m.indexOf('unavailable')>=0||m.indexOf('offline')>=0)toast('Sem conexão. Tente de novo.');
  else toast('Não consegui salvar. Tente de novo.');
}
function gravar(p){
  ui.ocupado=true;render();
  return p.then(function(r){ui.ocupado=false;render();return r},
    function(e){ui.ocupado=false;erroGravar(e);render();throw e});
}
function docRef(col,id){return FB.doc(fs,col,id)}
function setDoc(col,id,dados,merge){return FB.setDoc(docRef(col,id),dados,{merge:merge!==false})}
function delDoc(col,id){return FB.deleteDoc(docRef(col,id))}
function novoId(){return C.uid()+C.uid().slice(0,4)}

function log(tipo,texto){
  var id=novoId();
  db.log.unshift({id:id,ts:Date.now(),type:tipo,text:texto});
  return setDoc('log',id,{ts:FB.serverTimestamp(),tsLocal:Date.now(),type:tipo,text:texto},false)
    .catch(function(e){console.error('log',e)});
}
/* Grava a escala de um ou mais meses. A geração substitui o mês inteiro.
   Os outros ajustes entram em transação e só mudam o que a tela alterou
   desde a última escala vista, para não apagar uma troca feita no meio. */
function gravarMeses(chaves, substituir){
  var ops=[];
  (chaves||[]).forEach(function(k){
    var m=db.months[k];if(!m)return;
    var local=m.schedule?JSON.parse(JSON.stringify(m.schedule)):null;
    var base=null;
    if(!substituir&&Object.prototype.hasOwnProperty.call(baseEscalas,k)&&baseEscalas[k]){
      base=JSON.parse(JSON.stringify(baseEscalas[k]));
    }
    ops.push(FB.runTransaction(fs,function(tx){
      return tx.get(docRef('months',k)).then(function(snap){
        var atual=snap.exists()?(snap.data()||{}):{};
        var schedule=C.mesclarEscala(base,local,atual.schedule||null);
        // openedAt/closesAt não são o ajuste da escala: ficam os do servidor.
        tx.set(docRef('months',k),{
          openedAt:snap.exists()?(atual.openedAt==null?null:atual.openedAt):(m.openedAt||null),
          closesAt:snap.exists()?(atual.closesAt==null?null:atual.closesAt):(m.closesAt||null),
          schedule:schedule
        });
        return schedule;
      });
    }).then(function(schedule){
      baseEscalas[k]=schedule?JSON.parse(JSON.stringify(schedule)):null;
      if(db.months[k]&&schedule)db.months[k].schedule=JSON.parse(JSON.stringify(schedule));
    }));
  });
  return Promise.all(ops);
}
function mesesComEscala(){return Object.keys(db.months).filter(function(k){return db.months[k].schedule})}

/* ---------- login do voluntário sem expor os dígitos ----------
   O banco guarda, em volKeys/{hash}, quais voluntários entram com cada
   "ficha" (nome|dígitos). O hash é SHA-256 e ninguém consegue listar a
   coleção: só dá para conferir uma ficha de cada vez. Os dígitos ficam
   em volPrivate, que só o adm lê. */
function hashFicha(t){
  var dados=new TextEncoder().encode(CONFIG_FIREBASE.projectId+'|'+t);
  return crypto.subtle.digest('SHA-256',dados).then(function(b){
    return Array.from(new Uint8Array(b)).map(function(x){return ('0'+x.toString(16)).slice(-2)}).join('');
  });
}
/* Grava as diferenças entre dois índices de fichas (antes e depois de uma mudança). */
function gravarFichas(antes,depois,batch){
  var mudou=Object.keys(Object.assign({},antes,depois)).filter(function(t){
    return JSON.stringify(antes[t]||[])!==JSON.stringify(depois[t]||[]);
  });
  return Promise.all(mudou.map(hashFicha)).then(function(hs){
    hs.forEach(function(h,i){
      var ids=depois[mudou[i]]||[];
      if(ids.length)batch.set(docRef('volKeys',h),{vols:ids});else batch.delete(docRef('volKeys',h));
    });
  });
}
/* Aplica uma mudança no cadastro (voluntário + dígitos + fichas) de uma vez só. */
function salvarCadastro(id,dadosVol,digitos,excluir,antes){
  antes=antes||C.loginIndex(db.volunteers,db.privado);
  var vols=db.volunteers.filter(function(v){return v.id!==id}),priv=Object.assign({},db.privado);
  if(excluir)delete priv[id];
  else{
    var atual=vol(id)||{id:id};
    vols.push(Object.assign({},atual,dadosVol));
    if(digitos!=null)priv[id]=digitos;
  }
  var depois=C.loginIndex(vols,priv),batch=FB.writeBatch(fs);
  return gravarFichas(antes,depois,batch).then(function(){
    if(excluir){batch.delete(docRef('volunteers',id));batch.delete(docRef('volPrivate',id))}
    else{
      batch.set(docRef('volunteers',id),dadosVol,{merge:true});
      if(digitos!=null)batch.set(docRef('volPrivate',id),{phone4:digitos});
    }
    return batch.commit();
  });
}
/* Instalações antigas guardavam os 4 dígitos dentro de volunteers, visíveis para
   qualquer um. Quando um adm abre o painel, eles migram para volPrivate. */
var migrando=false;
function migrarDigitos(){
  if(migrando||!ui.admin)return;
  var velhos=db.volunteers.filter(function(v){return v.phone4!=null});
  if(!velhos.length)return;
  migrando=true;
  var priv=Object.assign({},db.privado);
  velhos.forEach(function(v){priv[v.id]=String(v.phone4)});
  var batch=FB.writeBatch(fs);
  gravarFichas({},C.loginIndex(db.volunteers,priv),batch).then(function(){
    velhos.forEach(function(v){
      batch.set(docRef('volPrivate',v.id),{phone4:String(v.phone4)});
      batch.update(docRef('volunteers',v.id),{phone4:FB.deleteField()});
    });
    return batch.commit();
  }).then(function(){
    return log('adm','Cadastro atualizado: os 4 dígitos de '+velhos.length+' voluntário(s) agora ficam protegidos');
  }).catch(function(e){console.error('migração',e)}).then(function(){migrando=false});
}

/* ---------- carregamento ---------- */
function aplicarColecao(nome,snap){
  var itens=[];
  snap.forEach(function(d){var o=d.data()||{};o.id=d.id;itens.push(o)});
  if(nome==='volunteers')db.volunteers=itens.sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''))});
  if(nome==='roles')db.roles=itens.sort(function(a,b){return (a.ordem||0)-(b.ordem||0)||String(a.name||'').localeCompare(String(b.name||''))});
  if(nome==='events')db.events=itens;
  if(nome==='admins')db.admins=itens;
  if(nome==='invites')db.invites=itens;
  if(nome==='volPrivate'){db.privado={};itens.forEach(function(o){db.privado[o.id]=o.phone4})}
  if(nome==='months'){
    db.months={};baseEscalas={};
    itens.forEach(function(o){
      var sch=o.schedule||undefined;
      db.months[o.id]={openedAt:o.openedAt,closesAt:o.closesAt,schedule:sch};
      baseEscalas[o.id]=sch?JSON.parse(JSON.stringify(sch)):null;
    });
  }
  if(nome==='avail'){db.avail={};itens.forEach(function(o){db.avail[o.id]=o.byVol||{}})}
  if(nome==='log')db.log=itens.map(function(o){return {id:o.id,ts:o.tsLocal||Date.now(),type:o.type,text:o.text}});
}
function assinar(nome,lista,consulta){
  var q=consulta||FB.collection(fs,nome);
  var un=FB.onSnapshot(q,function(snap){
    aplicarColecao(nome,snap);
    if(BASE.indexOf(nome)>=0){carregadas[nome]=1;ui.baseOk=BASE.every(function(n){return carregadas[n]})}
    if(ui.admin&&(nome==='volunteers'||nome==='volPrivate'))migrarDigitos();
    render();
  },function(e){
    console.error('assinatura '+nome,e);
    if(!ui.admin&&String(e&&e.code||e).indexOf('permission')>=0){
      // A sessão do voluntário deixou de valer (o adm mudou o cadastro, por exemplo).
      sairVolLocal('Seu cadastro foi alterado. Entre de novo.');render();return;
    }
    ui.falha='Não consegui carregar os dados ('+nome+'). Verifique a conexão e recarregue a página.';
    render();
  });
  lista.push(un);
}
/* Os dados só são lidos por quem entrou: adm, ou voluntário com sessão válida. */
var BASE=['volunteers','roles','events','months','avail'],carregadas={};
function assinarBase(){
  if(assinaturas.length)return;
  BASE.forEach(function(n){assinar(n,assinaturas)});
}
function desassinarBase(){
  assinaturas.forEach(function(f){try{f()}catch(e){}});assinaturas=[];
  var p=db.privado;db=C.empty();db.privado=p;ui.baseOk=false;carregadas={};
}
function assinarAdm(){
  desassinarAdm();
  assinar('admins',assinaturasAdm);
  assinar('volPrivate',assinaturasAdm);
  assinar('invites',assinaturasAdm);
  assinar('log',assinaturasAdm,FB.query(FB.collection(fs,'log'),FB.orderBy('tsLocal','desc'),FB.limit(80)));
}
function desassinarAdm(){assinaturasAdm.forEach(function(f){try{f()}catch(e){}});assinaturasAdm=[];db.admins=[];db.invites=[];db.log=[];db.privado={}}

/* ---------- blocos comuns (iguais à demo) ---------- */
function mesNav(){
  return '<div class="mes"><button class="btn mini" data-a="mes" data-n="-1" aria-label="Mês anterior">‹</button><b>'+
    esc(C.monthLabel(ui.month))+'</b><button class="btn mini" data-a="mes" data-n="1" aria-label="Próximo mês">›</button></div>';
}
function escalaHTML(month,occs,editavel,destaque){
  var sch=(db.months[month]||{}).schedule;
  if(!occs.length)return '<p class="sub">Nenhum culto neste período.</p>';
  var avisos={};
  if(editavel)C.alerts(db,month).forEach(function(a){avisos[a.occ.key+'|'+a.roleId+'|'+(a.volId||'')]=a.type});
  return occs.map(function(o){
    var h='<div class="occ"><div class="cab">'+esc(C.fmtDia(o.date))+'<small>'+esc(o.time)+' · '+esc(o.title)+'</small></div>';
    if(!sch||!sch.slots||!sch.slots[o.key])return h+'<p class="sub">Escala ainda não gerada.</p></div>';
    var liderId=(sch.leaders||{})[o.key];
    ['geral','midia'].forEach(function(team){
      var rs=db.roles.filter(function(r){return r.team===team&&(sch.slots[o.key][r.id]||[]).length});
      if(!rs.length)return;
      if(team==='midia')h+='<div class="eq">Mídias</div>';
      rs.forEach(function(r){
        h+='<div class="papel"><div class="nome">'+esc(r.name)+'</div><div class="gente">';
        sch.slots[o.key][r.id].forEach(function(v,k){
          var p=v&&vol(v),al=avisos[o.key+'|'+r.id+'|'+(v||'')],rei=!!(v&&v===liderId);
          var cls='chip'+(p?'':' aberta')+(p&&al?' av':'')+(destaque&&v===destaque?' on':'')+(rei?' rei':'');
          var txt=(rei?COROA:'')+'<span>'+(p&&al?'<span class="pt"></span>':'')+esc(p?p.name:'Em aberto')+'</span>';
          h+=editavel?'<button class="'+cls+'" data-a="editarVaga" data-k="'+esc(o.key)+'" data-r="'+r.id+'" data-i="'+k+'">'+txt+'</button>'
            :'<span class="'+cls+'"'+(destaque&&v===destaque?' style="border-color:#fff;font-weight:700"':'')+'>'+txt+'</span>';
        });
        h+='</div></div>';
      });
    });
    return h+'</div>';
  }).join('');
}

/* ---------- área do voluntário ---------- */
function telaVol(){
  if(!ui.volId)return loginVol();
  if(!ui.baseOk)return '<div class="card"><p class="sub">Carregando…</p></div>';
  if(!vol(ui.volId)||vol(ui.volId).active===false){sairVolLocal();return loginVol()}
  var v=vol(ui.volId),h='<div class="linha entre"><h1>Olá, '+esc(v.nick||v.name.split(' ')[0])+'</h1><button class="btn mini" data-a="sairVol">Sair</button></div>';
  h+='<div class="abas" role="tablist">'+[['disp','Disponibilidade'],['minha','Minha escala'],['geral','Escala geral']].map(function(t){
    return '<button class="aba'+(ui.volTab===t[0]?' on':'')+'" data-a="volTab" data-t="'+t[0]+'">'+t[1]+'</button>'}).join('')+'</div>';
  if(ui.volTab==='disp')h+=volDisp(v);
  else if(ui.volTab==='minha')h+=volMinha(v);
  else h+=volGeral(v);
  return h;
}
function loginVol(){
  return '<h1>Escala de voluntários</h1><p class="sub">Entre para marcar os dias em que você pode servir e ver a sua escala.</p>'+
  '<div class="card"><label for="vnome">Seu primeiro nome ou apelido</label><input type="text" id="vnome" autocomplete="nickname" placeholder="Ex.: João ou Jota">'+
  '<label for="vdig">4 últimos dígitos do seu celular</label><input type="text" id="vdig" inputmode="numeric" maxlength="4" placeholder="0000">'+
  (ui.err?'<div class="erro">'+esc(ui.err)+'</div>':'')+
  '<button class="btn pri larga" style="margin-top:14px" data-a="entrarVol"'+(ui.ocupado?' disabled':'')+'>'+(ui.ocupado?'Entrando…':'Entrar')+'</button></div>';
}
function volDisp(v){
  var m=openMonth();
  if(!m)return '<div class="card"><h3>Seleção encerrada</h3><p class="sub">No momento não há mês aberto para marcar disponibilidade. Se precisar mudar algo, fale com o adm.</p></div>';
  var occs=C.occurrences(db,m),salvo=(db.avail[m]||{})[v.id];
  if(!ui.draft||ui.draft.month!==m){
    var ant=(db.avail[C.addMonths(m,-1)]||{})[v.id];
    ui.draft={month:m,days:salvo?(salvo.days||[]).slice():[],midia:salvo?!!salvo.midia:!!(ant&&ant.midia),indisp:salvo?!!salvo.indisp:false,dirty:false};
  }
  var nd=ui.draft.indisp;
  var h='<div class="card"><h2>'+esc(C.monthLabel(m))+'</h2><h3>Em quais cultos você pode servir?</h3>'+
    '<p class="sub">Você pode alterar até '+esc(C.fmtQuando(db.months[m].closesAt))+'.</p>'+
    '<div class="linha" style="margin-top:10px"><button class="btn mini" data-a="todos" data-v="1">Marcar todos</button><button class="btn mini" data-a="todos" data-v="0">Limpar</button></div>';
  if(!occs.length)h+='<p class="sub">O adm ainda não cadastrou cultos para este mês.</p>';
  occs.forEach(function(o){
    var on=!nd&&ui.draft.days.indexOf(o.key)>=0;
    h+='<button class="dia'+(on?' on':'')+(nd?' apagado':'')+'" data-a="dia" data-k="'+esc(o.key)+'" role="checkbox" aria-checked="'+on+'"><span class="cx">'+(on?'✓':'')+'</span>'+
      '<span><span class="dt">'+esc(C.fmtDia(o.date))+' · '+esc(o.time)+'</span><br><span class="tt">'+esc(o.title)+'</span></span></button>';
  });
  h+='<button class="dia nao'+(nd?' on':'')+'" data-a="indispMes" role="checkbox" aria-checked="'+nd+'" style="margin-top:14px"><span class="cx">'+(nd?'✓':'')+'</span>'+
    '<span><span class="dt">Não posso servir neste mês</span><br><span class="tt">'+(nd?'O adm verá que você respondeu e está indisponível.':'Use se você não pode em nenhum culto de '+esc(C.monthLabel(m))+'.')+'</span></span></button>';
  h+='</div>';
  if(!nd)h+='<div class="card"><h2>Mídias</h2><button class="dia'+(ui.draft.midia?' on':'')+'" data-a="midia" role="checkbox" aria-checked="'+ui.draft.midia+'"><span class="cx">'+(ui.draft.midia?'✓':'')+'</span>'+
    '<span><span class="dt">Também sirvo nas Mídias neste mês</span><br><span class="tt">Em cada culto você entra em só uma equipe.</span></span></button></div>';
  h+='<button class="btn pri larga" style="margin-top:14px" data-a="salvarDisp"'+(ui.ocupado?' disabled':'')+'>'+(ui.ocupado?'Salvando…':(salvo?(ui.draft.dirty?'Salvar alterações':(nd?'Resposta salva':'Disponibilidade salva')):(nd?'Enviar indisponibilidade':'Enviar disponibilidade')))+'</button>'+
    (salvo&&!ui.draft.dirty?'<p class="sub" style="text-align:center">'+(salvo.indisp?'Você marcou que não pode servir em '+esc(C.monthLabel(m))+'.':'Resposta registrada')+' em '+esc(C.fmtQuando(salvo.updatedAt))+'.</p>':'');
  return h;
}
function volMinha(v){
  var n=Date.now(),itens=[];
  Object.keys(db.months).sort().forEach(function(m){
    var sch=db.months[m].schedule;if(!sch||!sch.published||!sch.slots)return;
    C.occurrences(db,m).forEach(function(o){
      if(o.dt<n-6*3600e3)return;
      Object.keys(sch.slots[o.key]||{}).forEach(function(rid){
        if((sch.slots[o.key][rid]||[]).indexOf(v.id)>=0)itens.push({m:m,o:o,rid:rid});
      });
    });
  });
  if(!itens.length)return '<div class="card"><h3>Nenhuma escala por enquanto</h3><p class="sub">Quando o adm publicar a escala, os seus dias aparecem aqui.</p></div>';
  return '<div class="card"><h2>Seus próximos dias</h2>'+itens.map(function(it){
    var r=role(it.rid)||{name:'Vaga'},pode=C.canSwap(it.o,n),sch=db.months[it.m].schedule;
    var eLider=(sch.leaders||{})[it.o.key]===v.id;
    return '<div class="occ"><div class="cab">'+esc(C.fmtDia(it.o.date))+'<small>'+esc(it.o.time)+' · '+esc(it.o.title)+'</small></div>'+
      '<div class="linha entre" style="margin-top:8px"><span class="chip">'+esc(r.name)+(r.team==='midia'?' · Mídias':'')+'</span>'+
      (eLider?'<span class="tag" style="border-color:#f2c94c;color:#f2c94c;display:inline-flex;align-items:center;gap:5px" title="Líder da noite">'+COROA+'Líder</span>':'')+
      (pode?'<button class="btn mini" data-a="pedirTroca" data-m="'+it.m+'" data-k="'+esc(it.o.key)+'" data-r="'+it.rid+'">Não posso servir</button>'
           :'<span class="sub" style="text-align:right">Menos de 3 dias: procure o adm</span>')+'</div></div>';
  }).join('')+'</div>';
}
function volGeral(v){
  var pubs=Object.keys(db.months).filter(function(m){var s=db.months[m].schedule;return s&&s.published}).sort();
  if(!pubs.length)return '<div class="card"><p class="sub">Nenhuma escala publicada ainda.</p></div>';
  if(pubs.indexOf(ui.month)<0)ui.month=pubs.indexOf(C.monthKey(new Date()))>=0?C.monthKey(new Date()):pubs[pubs.length-1];
  return mesNav()+'<div class="card">'+escalaHTML(ui.month,C.occurrences(db,ui.month),false,v.id)+'</div>';
}

/* ---------- área de adm ---------- */
function telaAdm(){
  if(!ui.admin){
    if(ui.admModo==='primeiro')return '<h1>Primeiro login</h1><p class="sub">Crie a sua senha. Só funciona para e-mails convidados na aba Adms.</p>'+
      '<div class="card"><label for="pemail">E-mail do convite</label><input type="email" id="pemail" autocomplete="username" inputmode="email">'+
      '<label for="psenha">Senha (mínimo 6 caracteres)</label><input type="password" id="psenha" autocomplete="new-password">'+
      '<label for="psenha2">Confirme a senha</label><input type="password" id="psenha2" autocomplete="new-password">'+
      (ui.err?'<div class="erro">'+esc(ui.err)+'</div>':'')+
      '<button class="btn pri larga" style="margin-top:14px" data-a="criarSenha"'+(ui.ocupado?' disabled':'')+'>'+(ui.ocupado?'Criando…':'Criar senha e entrar')+'</button></div>'+
      '<div class="rodape"><a href="javascript:void(0)" data-a="modoAdm" data-m="entrar">Já tenho senha</a></div>';
    if(ui.admModo==='esqueci')return '<h1>Recuperar senha</h1><p class="sub">Enviamos um link no seu e-mail para você criar uma senha nova.</p>'+
      '<div class="card"><label for="remail">E-mail</label><input type="email" id="remail" autocomplete="username" inputmode="email">'+
      (ui.err?'<div class="erro">'+esc(ui.err)+'</div>':'')+
      '<button class="btn pri larga" style="margin-top:14px" data-a="enviarReset"'+(ui.ocupado?' disabled':'')+'>Enviar link</button></div>'+
      '<div class="rodape"><a href="javascript:void(0)" data-a="modoAdm" data-m="entrar">Voltar</a></div>';
    return '<h1>Área de adm</h1><div class="card"><label for="aemail">E-mail</label><input type="email" id="aemail" autocomplete="username" inputmode="email">'+
      '<label for="asenha">Senha</label><input type="password" id="asenha" autocomplete="current-password">'+
      (ui.err?'<div class="erro">'+esc(ui.err)+'</div>':'')+
      '<button class="btn pri larga" style="margin-top:14px" data-a="entrarAdm"'+(ui.ocupado?' disabled':'')+'>'+(ui.ocupado?'Entrando…':'Entrar')+'</button></div>'+
      '<div class="rodape"><a href="javascript:void(0)" data-a="modoAdm" data-m="primeiro">Primeiro login</a> · <a href="javascript:void(0)" data-a="modoAdm" data-m="esqueci">Esqueci a senha</a></div>';
  }
  var abas=[['inicio','Início'],['escala','Escala'],['cultos','Cultos'],['vagas','Vagas'],['vols','Voluntários'],['adms','Adms']];
  var h='<div class="linha entre"><h1>Painel do adm</h1><button class="btn mini" data-a="sairAdm">Sair</button></div>'+
    '<div class="abas" role="tablist">'+abas.map(function(t){return '<button class="aba'+(ui.admTab===t[0]?' on':'')+'" data-a="admTab" data-t="'+t[0]+'">'+t[1]+'</button>'}).join('')+'</div>';
  return h+({inicio:admInicio,escala:admEscala,cultos:admCultos,vagas:admVagas,vols:admVols,adms:admAdms}[ui.admTab])();
}
function semanaTxt(off){
  var n=Date.now()+(off||0)*7*C.DIA,w=C.weekRange(n),a=new Date(w.ini),b=new Date(w.fim-1);
  return C.zapText(db,C.weekOccs(db,n),'Escala da semana · '+C.pad(a.getDate())+'/'+C.pad(a.getMonth()+1)+' a '+C.pad(b.getDate())+'/'+C.pad(b.getMonth()+1),ASSINATURA);
}
function semanaLabel(off){
  var w=C.weekRange(Date.now()+off*7*C.DIA),a=new Date(w.ini),b=new Date(w.fim-1);
  if(a.getMonth()===b.getMonth())return C.pad(a.getDate())+' a '+C.pad(b.getDate())+'/'+C.pad(b.getMonth()+1);
  return C.pad(a.getDate())+'/'+C.pad(a.getMonth()+1)+' a '+C.pad(b.getDate())+'/'+C.pad(b.getMonth()+1);
}
function indisponiveis(m){
  if(!m)return [];
  var a=db.avail[m]||{};
  return db.volunteers.filter(function(v){return v.active!==false&&a[v.id]&&a[v.id].indisp});
}
function naoResponderam(m){
  if(!m)return [];
  var a=db.avail[m]||{};
  return db.volunteers.filter(function(v){return v.active!==false&&!a[v.id]});
}
function primeirosPassos(){
  var faltas=[];
  if(!db.volunteers.length)faltas.push('cadastrar os voluntários na aba <b>Voluntários</b>');
  if(!db.roles.length)faltas.push('criar as vagas de serviço na aba <b>Vagas</b>');
  if(!db.events.length)faltas.push('cadastrar os cultos na aba <b>Cultos</b>');
  if(!faltas.length)return '';
  return '<div class="card"><h2>Para começar</h2><p class="sub">Falta:</p><ul class="lista">'+
    faltas.map(function(f){return '<li>'+f+'</li>'}).join('')+'</ul>'+
    '<p class="sub" style="margin-top:10px">Depois disso, abra a seleção do mês na aba <b>Escala</b> e mande o link no grupo.</p></div>';
}
function admInicio(){
  var inicio=primeirosPassos();
  if(inicio)return inicio;
  var m=openMonth()||lastOpened(),nr=naoResponderam(m),al=[];
  Object.keys(db.months).forEach(function(k){
    C.alerts(db,k).forEach(function(a){var n=Date.now();if(a.occ.dt>n-C.DIA&&a.occ.dt<n+14*C.DIA)al.push(C.alertText(a))});
  });
  var h='<div class="card"><div class="linha entre"><h2>Escala da semana</h2><button class="btn mini pri" data-a="copiarSemana" aria-label="Copiar">⧉</button></div>'+
    '<select id="semSel" data-a="trocarSemana" style="margin-top:10px">'+[-1,0,1,2].map(function(o){
      return '<option value="'+o+'"'+(ui.semOff===o?' selected':'')+'>'+esc(semanaLabel(o))+'</option>'}).join('')+'</select>'+
    '<pre class="zap">'+esc(semanaTxt(ui.semOff))+'</pre></div>';
  h+='<div class="card"><h2>Histórico</h2>'+(al.length?'<p class="sub">Alertas dos próximos 14 dias</p>':'')+
    al.slice(0,5).map(function(t){return '<div class="aviso">'+esc(t)+'</div>'}).join('')+
    (al.length>5?'<p class="sub">E mais '+(al.length-5)+'. Veja todos na aba Escala.</p>':'')+
    '<ul class="lista" style="margin-top:10px">'+(db.log.slice(0,25).map(function(l){
      return '<li><span class="qd">'+esc(C.fmtQuando(l.ts).replace(' às ',' '))+'</span><span class="cresce">'+esc(l.text)+'</span></li>'}).join('')||'<li class="sub">Nada registrado ainda.</li>')+'</ul></div>';
  var ind=indisponiveis(m);
  h+='<div class="card"><div class="linha entre"><h2>Não responderam'+(m?' · '+esc(C.monthLabel(m)):'')+'</h2>'+
    (nr.length?'<button class="btn mini" data-a="copiarNR" aria-label="Copiar">⧉</button>':'')+'</div>'+
    (!m?'<p class="sub">Nenhum mês aberto ainda. Abra a seleção na aba Escala.</p>':
     nr.length?'<p class="sub">'+nr.length+' de '+db.volunteers.filter(function(v){return v.active!==false}).length+' voluntários.</p><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">'+
       nr.map(function(v){return '<span class="chip">'+esc(v.name)+'</span>'}).join('')+'</div>'
     :'<p class="sub">Todos responderam.</p>')+'</div>';
  if(ind.length)h+='<div class="card"><h2>Não podem servir'+(m?' · '+esc(C.monthLabel(m)):'')+'</h2>'+
    '<p class="sub">'+ind.length+(ind.length===1?' respondeu':' responderam')+' que não pode servir neste mês.</p>'+
    '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">'+
    ind.map(function(v){return '<span class="chip av"><span class="pt"></span>'+esc(v.name)+'</span>'}).join('')+'</div></div>';
  return h;
}
function admEscala(){
  var m=ui.month,mo=db.months[m],n=Date.now(),occs=C.occurrences(db,m),sch=mo&&mo.schedule;
  var ativos=db.volunteers.filter(function(v){return v.active!==false}).length,resp=Object.keys(db.avail[m]||{}).length;
  var h=mesNav()+'<div class="card"><h2>Seleção dos voluntários</h2>';
  if(!occs.length)h+='<p class="sub">Não há cultos neste mês. Cadastre na aba Cultos.</p>';
  else if(!mo||!mo.openedAt)h+='<p class="sub">Ainda não aberta. Ao abrir, os voluntários têm 4 dias para responder.</p><button class="btn pri larga" style="margin-top:10px" data-a="abrirMes">Abrir seleção por 4 dias</button>';
  else if(mo.closesAt>n)h+='<p><span class="tag ok">Aberta</span> até '+esc(C.fmtQuando(mo.closesAt))+'</p><p class="sub">'+resp+' de '+ativos+' responderam.</p><button class="btn mini" data-a="encerrarMes">Encerrar agora</button>';
  else h+='<p><span class="tag">Encerrada</span> em '+esc(C.fmtQuando(mo.closesAt))+'</p><p class="sub">'+resp+' de '+ativos+' responderam.</p>'+
    '<label>Reabrir por</label><div class="linha"><input type="number" id="reabQ" min="1" value="24" style="width:90px"><select id="reabU"><option value="h">horas</option><option value="d">dias</option></select><button class="btn" data-a="reabrir">Reabrir</button></div>';
  h+='</div>';
  if(occs.length){
    h+='<div class="card"><h2>Escala do mês</h2>';
    if(!sch)h+='<p class="sub">O sistema distribui os voluntários disponíveis e evita a mesma pessoa em cultos seguidos.</p><button class="btn pri larga" style="margin-top:10px" data-a="gerar"'+(ui.ocupado?' disabled':'')+'>Gerar escala automática</button>';
    else{
      var al=C.alerts(db,m);
      h+='<p><span class="tag '+(sch.published?'ok':'al')+'">'+(sch.published?'Publicada para os voluntários':'Rascunho, só o adm vê')+'</span></p>'+
        '<div class="linha" style="flex-wrap:wrap;margin-top:8px"><button class="btn mini pri" data-a="publicar">'+(sch.published?'Despublicar':'Publicar')+'</button>'+
        '<button class="btn mini" data-a="copiarMes" aria-label="Copiar mês">⧉</button><button class="btn mini" data-a="gerarDeNovo">Gerar de novo</button></div>'+
        (al.length?'<details><summary>'+al.filter(function(a){return a.type==='aberta'}).length+' vagas em aberto · '+al.filter(function(a){return a.type==='seguido'}).length+' em cultos seguidos · '+al.filter(function(a){return a.type==='indisp'}).length+' fora da disponibilidade</summary>'+al.map(function(a){return '<div class="aviso">'+esc(C.alertText(a))+'</div>'}).join('')+'</details>':'<p class="sub">Sem alertas.</p>')+
        '<p class="sub" style="margin-top:12px">Toque em um nome para trocar a pessoa.</p>'+escalaHTML(m,occs,true);
    }
    h+='</div>';
  }
  return h;
}
function admCultos(){
  var h='<div class="card"><h2>Novo culto ou evento</h2><label for="ctit">Nome</label><input type="text" id="ctit" placeholder="Ex.: Culto de Domingo">'+
    '<div class="grade2"><div><label for="cdata">Data</label><input type="date" id="cdata"></div><div><label for="chora">Horário</label><input type="time" id="chora" value="19:00"></div></div>'+
    '<button class="dia" id="crep" data-a="alternaRep" role="checkbox" aria-checked="false"><span class="cx"></span><span class="dt">Repetir evento em todas as semanas</span></button>'+
    '<button class="btn pri larga" style="margin-top:12px" data-a="addCulto">Adicionar</button></div>';
  h+='<div class="card"><h2>Cadastrados</h2><ul class="lista">'+(db.events.map(function(e){
    return '<li><span class="cresce"><b>'+esc(e.title)+'</b><br><span class="sub">'+(e.weekly?'Toda semana, '+esc(C.fmtDia(e.date).slice(0,3))+' '+esc(e.time)+', desde '+esc(C.fmtDia(e.date).slice(4)):esc(C.fmtDia(e.date))+' · '+esc(e.time))+'</span></span>'+
      '<button class="btn mini perigo" data-a="delCulto" data-id="'+e.id+'">Excluir</button></li>'}).join('')||'<li class="sub">Nenhum culto cadastrado.</li>')+'</ul></div>';
  var occs=C.occurrences(db,ui.month);
  h+=mesNav()+'<div class="card"><h2>Datas do mês</h2><p class="sub">Ajuste as vagas de uma data específica ou cancele um dia.</p><ul class="lista">'+(occs.map(function(o){
    var e=db.events.filter(function(x){return x.id===o.eventId})[0]||{},tem=e.over&&e.over[o.date];
    return '<li><span class="cresce"><b>'+esc(C.fmtDia(o.date))+'</b> · '+esc(o.time)+'<br><span class="sub">'+esc(o.title)+(tem?' · vagas ajustadas':'')+'</span></span>'+
      '<button class="btn mini" data-a="vagasDia" data-k="'+esc(o.key)+'">Vagas</button>'+
      (e.weekly?'<button class="btn mini perigo" data-a="cancelarDia" data-k="'+esc(o.key)+'">Cancelar</button>':'')+'</li>'}).join('')||'<li class="sub">Nenhuma data neste mês.</li>')+'</ul></div>';
  return h;
}
function admVagas(){
  function grupo(team,tit){
    var rs=db.roles.filter(function(r){return r.team===team});
    return '<div class="card"><h2>'+tit+'</h2><ul class="lista">'+(rs.map(function(r){
      return '<li><span class="cresce"><b>'+esc(r.name)+'</b></span><span class="passo"><button data-a="qtd" data-id="'+r.id+'" data-n="-1" aria-label="Menos">−</button><b>'+r.qty+'</b><button data-a="qtd" data-id="'+r.id+'" data-n="1" aria-label="Mais">+</button></span>'+
        '<button class="btn mini perigo" data-a="delVaga" data-id="'+r.id+'">Excluir</button></li>'}).join('')||'<li class="sub">Nenhuma vaga.</li>')+'</ul></div>';
  }
  return '<p class="sub" style="margin-top:14px">A quantidade vale para todos os cultos. Para um evento específico, ajuste em Cultos, Datas do mês.</p>'+
    grupo('geral','Voluntários')+grupo('midia','Mídias')+
    '<div class="card"><h2>Nova vaga</h2><label for="vgnome">Função</label><input type="text" id="vgnome" placeholder="Ex.: Recepção">'+
    '<div class="grade2"><div><label for="vgeq">Equipe</label><select id="vgeq"><option value="geral">Voluntários</option><option value="midia">Mídias</option></select></div>'+
    '<div><label for="vgq">Pessoas por culto</label><input type="number" id="vgq" min="1" value="1"></div></div>'+
    '<button class="btn pri larga" style="margin-top:12px" data-a="addVaga">Criar vaga</button></div>';
}
function admVols(){
  return '<div class="card"><h2>Novo voluntário</h2><label for="nvn">Nome completo</label><input type="text" id="nvn">'+
    '<label for="nva">Apelido (opcional)</label><input type="text" id="nva" placeholder="Como a pessoa é conhecida">'+
    '<label for="nvd">4 últimos dígitos do celular</label><input type="text" id="nvd" inputmode="numeric" maxlength="4">'+
    '<button class="btn pri larga" style="margin-top:12px" data-a="addVol">Cadastrar</button></div>'+
    '<div class="card"><h2>Cadastro · '+db.volunteers.length+'</h2><ul class="lista">'+(db.volunteers.map(function(v){
      return '<li><span class="cresce"><b>'+esc(v.name)+'</b><br><span class="sub">'+(v.nick?'apelido '+esc(v.nick)+' · ':'')+'final '+esc(db.privado[v.id]||'?')+(v.active===false?' · inativo':'')+'</span></span>'+
        '<button class="btn mini" data-a="ativo" data-id="'+v.id+'">'+(v.active===false?'Ativar':'Pausar')+'</button>'+
        '<button class="btn mini" data-a="editVol" data-id="'+v.id+'">Editar</button></li>'}).join('')||'<li class="sub">Nenhum voluntário.</li>')+'</ul></div>';
}
function admAdms(){
  var pend=(db.invites||[]).filter(function(i){return !db.admins.some(function(a){return String(a.email||'').toLowerCase()===i.id})});
  return '<div class="card"><h2>Administradores</h2><ul class="lista">'+(db.admins.map(function(a){
    return '<li><span class="cresce"><b>'+esc(a.name||a.email)+'</b><br><span class="sub">'+esc(a.email)+'</span></span>'+
      (a.id!==ui.admin&&db.admins.length>1?'<button class="btn mini perigo" data-a="delAdm" data-id="'+a.id+'">Remover</button>':'<span class="tag">você</span>')+'</li>'}).join('')||'<li class="sub">Carregando…</li>')+
    (pend.length?pend.map(function(i){return '<li><span class="cresce"><b>'+esc(i.name||i.id)+'</b><br><span class="sub">'+esc(i.id)+'</span></span><span class="tag al">aguardando primeiro login</span>'+
      '<button class="btn mini perigo" data-a="delConvite" data-id="'+esc(i.id)+'">Cancelar</button></li>'}).join(''):'')+'</ul></div>'+
    '<div class="card"><h2>Convidar adm</h2><label for="anome">Nome</label><input type="text" id="anome"><label for="amail">E-mail</label><input type="email" id="amail" inputmode="email">'+
    '<button class="btn pri larga" style="margin-top:12px" data-a="addAdm">Convidar</button>'+
    '<p class="sub" style="margin-top:10px">A pessoa convidada abre a Área de adm, toca em Primeiro login e cria a própria senha com este e-mail.</p></div>';
}

/* ---------- ações ---------- */
var A={
  fechar:function(){modal('')},
  fecharFundo:function(d,el,ev){if(ev.target===el)modal('')},
  mes:function(d){ui.month=C.addMonths(ui.month,+d.n)},
  volTab:function(d){ui.volTab=d.t},
  admTab:function(d){ui.admTab=d.t;if(d.t==='escala'){var m=openMonth();if(m)ui.month=m}},
  modoAdm:function(d){ui.admModo=d.m;ui.err=''},
  trocarSemana:function(d,el){ui.semOff=+el.value},

  /* ----- voluntário ----- */
  entrarVol:function(){
    var t=C.loginToken(val('vnome'),val('vdig'));
    if(t.error){ui.err=t.error;return}
    ui.err='';
    var uid=auth.currentUser&&auth.currentUser.uid,chave;
    gravar(hashFicha(t.token).then(function(h){
      chave=h;return FB.getDoc(docRef('volKeys',h));
    }).then(function(snap){
      var ids=snap.exists()?((snap.data()||{}).vols||[]):[];
      if(!ids.length)throw new Error('naoachou');
      if(ids.length>1)throw new Error('ambiguo');
      return FB.setDoc(docRef('sessions',uid),{vol:ids[0],key:chave,at:Date.now()}).then(function(){return ids[0]});
    }).then(function(id){
      ui.volId=id;ui.draft=null;ui.volTab='disp';
      lembrar('escala-vol',id);
      assinarBase();
    })).catch(function(e){
      var m=String(e&&e.message||'');
      ui.err=m==='naoachou'?'Não encontrei ninguém com esse nome e esses 4 dígitos. Confira com o adm como você foi cadastrado.':
        m==='ambiguo'?'Há mais de uma pessoa com esse nome e esses dígitos. Digite o nome completo.':
        'Não consegui entrar. Verifique a conexão e tente de novo.';
      render();
    });
  },
  sairVol:function(){
    var u=auth.currentUser;
    if(u&&u.isAnonymous)FB.deleteDoc(docRef('sessions',u.uid)).catch(function(){});
    sairVolLocal();
  },
  dia:function(d){
    if(ui.draft.indisp){ui.draft.indisp=false;ui.draft.days=[]}
    var i=ui.draft.days.indexOf(d.k);if(i>=0)ui.draft.days.splice(i,1);else ui.draft.days.push(d.k);
    ui.draft.dirty=true;
  },
  indispMes:function(){
    ui.draft.indisp=!ui.draft.indisp;
    if(ui.draft.indisp){ui.draft.days=[];ui.draft.midia=false}
    ui.draft.dirty=true;
  },
  todos:function(d){ui.draft.indisp=false;ui.draft.days=d.v==='1'?C.occurrences(db,ui.draft.month).map(function(o){return o.key}):[];ui.draft.dirty=true},
  midia:function(){if(ui.draft.indisp)return;ui.draft.midia=!ui.draft.midia;ui.draft.dirty=true},
  salvarDisp:function(){
    var m=ui.draft.month,v=vol(ui.volId),n=Date.now();
    if(!db.months[m]||db.months[m].closesAt<=n){toast('O prazo terminou. Fale com o adm.');ui.draft=null;return}
    var antes=(db.avail[m]||{})[v.id];
    var nd=!!ui.draft.indisp;
    var reg={days:nd?[]:ui.draft.days.slice(),midia:nd?false:!!ui.draft.midia,indisp:nd,respondedAt:antes?antes.respondedAt:n,updatedAt:n};
    var dados={byVol:{}};dados.byVol[v.id]=reg;
    var dias=reg.days.length,comMidia=reg.midia;
    gravar(FB.setDoc(docRef('avail',m),dados,{merge:true})
      .then(function(){
        ui.draft.dirty=false;
        toast(nd?'Anotado: você não serve neste mês.':(antes?'Alterações salvas.':'Disponibilidade enviada.'));
        return log('resp',v.name+(antes?' alterou':' respondeu')+' a disponibilidade de '+C.monthLabel(m)+' ('+(nd?'não pode servir':dias+' dias'+(comMidia?', com Mídias':''))+')');
      })).catch(function(){});
  },
  pedirTroca:function(d){
    pend=d;confirmar('Não pode servir neste dia?','O sistema passa a sua vaga para outro voluntário disponível e avisa o adm. Essa ação não pode ser desfeita por você.','confirmaTroca','Confirmar');
  },
  confirmaTroca:function(){
    var p=pend,volId=ui.volId;
    modal('');
    gravar(FB.runTransaction(fs,function(tx){
      return tx.get(docRef('months',p.m)).then(function(sm){
        return tx.get(docRef('avail',p.m)).then(function(sa){
          if(!sm.exists())throw new Error('mes');
          var tmp={volunteers:db.volunteers,roles:db.roles,events:db.events,log:[],
            months:{},avail:{}};
          tmp.months[p.m]=sm.data();
          tmp.avail[p.m]=(sa.exists()&&sa.data().byVol)||{};
          var r=C.requestSwap(tmp,p.m,p.k,p.r,volId,Date.now());
          if(!r.ok)throw new Error('regra:'+r.msg);
          tx.set(docRef('months',p.m),{schedule:tmp.months[p.m].schedule},{merge:true});
          var up={};up['byVol.'+volId+'.days']=(tmp.avail[p.m][volId]||{days:[]}).days;
          if(sa.exists())tx.update(docRef('avail',p.m),up);
          return r;
        });
      });
    }).then(function(r){
      toast(r.sub?'Pronto. '+r.sub.name+' assumiu a vaga.':'Pedido registrado. O adm foi avisado da vaga em aberto.');
      return log(r.sub?'troca':'aberta',r.msg);
    })).catch(function(e){
      var m=String(e&&e.message||'');
      if(m.indexOf('regra:')===0)toast(m.slice(6));
    });
  },

  /* ----- login de adm ----- */
  entrarAdm:function(){
    var e=val('aemail').toLowerCase(),s=$('asenha').value;
    if(!e||!s){ui.err='Informe e-mail e senha.';return}
    ui.err='';
    gravar(FB.signInWithEmailAndPassword(auth,e,s).then(function(cred){
      return FB.getDoc(docRef('admins',cred.user.uid)).then(function(snap){
        if(!snap.exists()){
          return FB.signOut(auth).then(function(){throw new Error('naoadm')});
        }
        ui.admin=cred.user.uid;ui.admModo='entrar';ui.admTab='inicio';ui.err='';assinarBase();assinarAdm();
      });
    })).catch(function(err){
      var c=String(err&&(err.code||err.message)||'');
      if(c.indexOf('naoadm')>=0)ui.err='Este e-mail não é adm neste sistema.';
      else if(c.indexOf('invalid-credential')>=0||c.indexOf('wrong-password')>=0||c.indexOf('user-not-found')>=0)ui.err='E-mail ou senha incorretos. Se ainda não tem senha, use Primeiro login.';
      else if(c.indexOf('too-many-requests')>=0)ui.err='Muitas tentativas. Aguarde alguns minutos.';
      else if(c.indexOf('network')>=0)ui.err='Sem conexão com a internet.';
      else ui.err='Não consegui entrar. Tente de novo.';
      render();
    });
  },
  criarSenha:function(){
    var e=val('pemail').toLowerCase(),s1=$('psenha').value,s2=$('psenha2').value;
    if(!e){ui.err='Informe o e-mail do convite.';return}
    if(s1.length<6){ui.err='A senha precisa ter pelo menos 6 caracteres.';return}
    if(s1!==s2){ui.err='As senhas não conferem.';return}
    ui.err='';
    gravar(FB.createUserWithEmailAndPassword(auth,e,s1).then(function(cred){
      var u=cred.user;
      return FB.getDoc(docRef('invites',e)).then(function(inv){
        if(!inv.exists())throw Object.assign(new Error('semconvite'),{usuario:u});
        var nome=(inv.data()||{}).name||e;
        return FB.setDoc(docRef('admins',u.uid),{email:e,name:nome,createdAt:Date.now()})
          .then(function(){
            ui.admin=u.uid;ui.admModo='entrar';ui.admTab='inicio';ui.err='';
            assinarBase();assinarAdm();
            toast('Bem-vindo(a), '+nome.split(' ')[0]+'!');
            return log('adm',nome+' criou o acesso de adm');
          });
      }).catch(function(err){
        // apaga a conta recém-criada se o convite não existir, para não deixar lixo
        return u.delete().catch(function(){}).then(function(){throw err});
      });
    })).catch(function(err){
      var c=String(err&&(err.code||err.message)||'');
      if(c.indexOf('semconvite')>=0||c.indexOf('permission')>=0)ui.err='Este e-mail não foi convidado. Peça a um adm para adicionar você na aba Adms.';
      else if(c.indexOf('email-already-in-use')>=0)ui.err='Este e-mail já tem senha. Use "Já tenho senha" ou "Esqueci a senha".';
      else if(c.indexOf('weak-password')>=0)ui.err='Senha muito fraca. Use pelo menos 6 caracteres.';
      else if(c.indexOf('invalid-email')>=0)ui.err='E-mail inválido.';
      else ui.err='Não consegui criar o acesso. Tente de novo.';
      render();
    });
  },
  enviarReset:function(){
    var e=val('remail').toLowerCase();
    if(!e){ui.err='Informe o e-mail.';return}
    ui.err='';
    gravar(FB.sendPasswordResetEmail(auth,e).then(function(){
      ui.admModo='entrar';toast('Link enviado. Veja a caixa de entrada (e o spam).');
    })).catch(function(){ui.err='Não consegui enviar. Confira o e-mail.';render()});
  },
  sairAdm:function(){
    // Para de ouvir os dados antes de sair, para não dar erro de permissão no meio do caminho.
    ui.admin=null;desassinarAdm();desassinarBase();sairVolLocal();
    gravar(FB.signOut(auth)).catch(function(){});
  },

  /* ----- adm: mês e escala ----- */
  copiarSemana:function(){copiar(semanaTxt(ui.semOff))},
  copiarNR:function(){var m=openMonth()||lastOpened();copiar('*Falta responder a disponibilidade de '+C.monthLabel(m)+':*\n'+naoResponderam(m).map(function(v){return '• '+v.name}).join('\n'))},
  copiarMes:function(){copiar(C.zapText(db,C.occurrences(db,ui.month).map(function(o){return {month:ui.month,occ:o}}),'Escala de '+C.monthLabel(ui.month),ASSINATURA))},
  abrirMes:function(){
    var n=Date.now(),m=ui.month;
    gravar(setDoc('months',m,{openedAt:n,closesAt:n+4*C.DIA}).then(function(){
      toast('Seleção aberta. Envie o link no grupo.');
      return log('adm','Seleção de '+C.monthLabel(m)+' aberta por 4 dias');
    })).catch(function(){});
  },
  encerrarMes:function(){
    var m=ui.month;
    gravar(setDoc('months',m,{closesAt:Date.now()}).then(function(){
      return log('adm','Seleção de '+C.monthLabel(m)+' encerrada');
    })).catch(function(){});
  },
  reabrir:function(){
    var q=Math.max(1,parseInt(val('reabQ'),10)||1),u=val('reabU'),m=ui.month;
    gravar(setDoc('months',m,{closesAt:Date.now()+q*(u==='d'?C.DIA:3600e3)}).then(function(){
      toast('Seleção reaberta.');
      return log('adm','Seleção de '+C.monthLabel(m)+' reaberta por '+q+' '+(u==='d'?'dia(s)':'hora(s)'));
    })).catch(function(){});
  },
  gerar:function(){
    var m=ui.month;
    db.months[m]=db.months[m]||{};
    db.months[m].schedule=C.generate(db,m);
    var al=C.alerts(db,m);
    modal('');
    gravar(gravarMeses([m],true).then(function(){
      toast('Escala gerada. Revise e publique.');
      return log('adm','Escala de '+C.monthLabel(m)+' gerada'+(al.length?' com '+al.length+' alerta(s)':''));
    })).catch(function(){});
  },
  gerarDeNovo:function(){confirmar('Gerar a escala de novo?','A escala atual deste mês será substituída e os ajustes feitos à mão serão perdidos.','gerar','Gerar de novo')},
  publicar:function(){
    var m=ui.month,s=db.months[m].schedule;s.published=!s.published;
    gravar(FB.updateDoc(docRef('months',m),{'schedule.published':s.published}).then(function(){
      return log('adm','Escala de '+C.monthLabel(m)+(s.published?' publicada':' despublicada'));
    })).catch(function(){});
  },
  editarVaga:function(d){
    var m=ui.month,o=C.occurrences(db,m).filter(function(x){return x.key===d.k})[0],r=role(d.r)||{name:'Vaga'};
    var atual=db.months[m].schedule.slots[d.k][d.r][+d.i],c=C.candidates(db,m,d.k,d.r);
    function linha(x,tag,cls){return '<button class="opc" data-a="porNaVaga" data-k="'+esc(d.k)+'" data-r="'+d.r+'" data-i="'+d.i+'" data-v="'+x.vol.id+'"><span>'+esc(x.vol.name)+'</span><span class="tag '+cls+'">'+tag+' · '+x.count+' no mês</span></button>'}
    var bons=c.filter(function(x){return x.avail&&x.midiaOk&&!x.seguido}),seg=c.filter(function(x){return x.avail&&x.midiaOk&&x.seguido}),
        resto=c.filter(function(x){return !(x.avail&&x.midiaOk)});
    var by=function(a,b){return a.count-b.count||a.vol.name.localeCompare(b.vol.name)};
    var lid=(db.months[m].schedule.leaders||{})[d.k];
    var blocoLider=atual&&vol(atual)?('<div class="eq">Líder da noite</div>'+
      (lid===atual?'<div class="opc" style="cursor:default">'+COROA+'<span class="cresce" style="margin-left:8px">'+esc(vol(atual).name)+' é o líder desta noite</span></div>'
        :'<button class="opc" data-a="porComoLider" data-k="'+esc(d.k)+'" data-v="'+atual+'">'+COROA+'<span class="cresce" style="margin-left:8px">Tornar '+esc(vol(atual).name)+' líder desta noite</span></button>')+
      '<button class="opc" data-a="sortearLider" data-k="'+esc(d.k)+'"><span>Sortear outro líder</span></button>'):'';
    modal('<h3>'+esc(r.name)+' · '+esc(C.fmtDia(o.date))+'</h3><p class="sub">Hoje: '+esc(atual&&vol(atual)?vol(atual).name:'em aberto')+'</p>'+blocoLider+'<div class="eq">Trocar a pessoa desta vaga</div>'+
      (bons.length?'<div class="eq">Sugeridos</div>'+bons.sort(by).map(function(x){return linha(x,'disponível','ok')}).join(''):'')+
      (seg.length?'<div class="eq">Disponíveis, mas em culto seguido</div>'+seg.sort(by).map(function(x){return linha(x,'seguido','al')}).join(''):'')+
      (resto.length?'<div class="eq">Não marcaram este dia'+(r.team==='midia'?' ou não são das Mídias':'')+'</div>'+resto.sort(by).map(function(x){return linha(x,'indisponível','')}).join(''):'')+
      '<button class="opc" data-a="porNaVaga" data-k="'+esc(d.k)+'" data-r="'+d.r+'" data-i="'+d.i+'" data-v=""><span>Deixar em aberto</span></button>'+
      '<button class="btn larga" style="margin-top:12px" data-a="fechar">Cancelar</button>');
    return false;
  },
  porNaVaga:function(d){
    var m=ui.month,arr=db.months[m].schedule.slots[d.k][d.r],sai=arr[+d.i];
    var o=C.occurrences(db,m).filter(function(x){return x.key===d.k})[0];
    arr[+d.i]=d.v||null;
    C.validateLeaders(db,m);
    var txt='Adm alterou '+C.fmtDia(o.date)+' ('+(role(d.r)||{name:'Vaga'}).name+'): '+(sai&&vol(sai)?'sai '+vol(sai).name+', ':'')+(d.v?'entra '+vol(d.v).name:'vaga em aberto');
    modal('');
    gravar(gravarMeses([m]).then(function(){return log('adm',txt)})).catch(function(){});
  },
  porComoLider:function(d){
    var m=ui.month,sch=db.months[m].schedule;sch.leaders=sch.leaders||{};sch.leaders[d.k]=d.v;
    var txt=(vol(d.v)||{}).name+' definido(a) como líder da noite em '+C.fmtDia(d.k.split('@')[1]);
    modal('');
    gravar(gravarMeses([m]).then(function(){return log('adm',txt)})).catch(function(){});
  },
  sortearLider:function(d){
    var m=ui.month,sch=db.months[m].schedule;sch.leaders=sch.leaders||{};
    sch.leaders[d.k]=C.pickLeader(db,m,d.k);
    modal('');
    gravar(gravarMeses([m]).then(function(){return log('adm','Líder da noite sorteado de novo em '+C.fmtDia(d.k.split('@')[1]))})).catch(function(){});
  },

  /* ----- adm: cultos ----- */
  alternaRep:function(d,el){var on=el.getAttribute('aria-checked')!=='true';el.setAttribute('aria-checked',on);el.classList.toggle('on',on);el.querySelector('.cx').textContent=on?'✓':'';return false},
  addCulto:function(){
    var t=val('ctit'),dt=val('cdata');
    if(!t||!dt){toast('Informe o nome e a data.');return false}
    var id=novoId(),ev={title:t,date:dt,time:val('chora')||'19:00',weekly:$('crep').getAttribute('aria-checked')==='true',skip:[],over:{}};
    db.events.push(Object.assign({id:id},ev));
    ui.month=dt.slice(0,7);
    mesesComEscala().forEach(function(m){C.syncSchedule(db,m)});
    gravar(setDoc('events',id,ev,false).then(function(){return gravarMeses(mesesComEscala())}).then(function(){
      toast('Culto adicionado.');return log('adm','Culto criado: '+t);
    })).catch(function(){});
  },
  delCulto:function(d){pend=d;confirmar('Excluir este culto?','Todas as datas dele saem do calendário e das escalas.','confirmaDelCulto','Excluir')},
  confirmaDelCulto:function(){
    var id=pend.id,e=db.events.filter(function(x){return x.id===id})[0];
    db.events=db.events.filter(function(x){return x.id!==id});
    mesesComEscala().forEach(function(m){
      var s=db.months[m].schedule;
      Object.keys(s.slots||{}).forEach(function(k){if(k.indexOf(id+'@')===0){delete s.slots[k];if(s.leaders)delete s.leaders[k]}});
    });
    modal('');
    gravar(delDoc('events',id).then(function(){return gravarMeses(mesesComEscala())}).then(function(){
      return log('adm','Culto excluído: '+(e?e.title:''));
    })).catch(function(){});
  },
  cancelarDia:function(d){pend=d;confirmar('Cancelar esta data?','Só este dia sai do calendário. As outras semanas continuam.','confirmaCancelar','Cancelar data')},
  confirmaCancelar:function(){
    var p=pend.k.split('@'),e=db.events.filter(function(x){return x.id===p[0]})[0];
    e.skip=(e.skip||[]).concat([p[1]]);
    var mk=p[1].slice(0,7),s=(db.months[mk]||{}).schedule;
    if(s){delete (s.slots||{})[pend.k];if(s.leaders)delete s.leaders[pend.k];C.validateLeaders(db,mk)}
    modal('');
    gravar(setDoc('events',e.id,{skip:e.skip}).then(function(){return gravarMeses([mk])}).then(function(){
      return log('adm',e.title+' de '+C.fmtDia(p[1])+' cancelado');
    })).catch(function(){});
  },
  vagasDia:function(d){
    var o=C.occurrences(db,ui.month).filter(function(x){return x.key===d.k})[0];
    pend={k:d.k,q:{}};C.slotsFor(db,o).forEach(function(s){pend.q[s.roleId]=s.qty});
    desenhaVagasDia(o);return false;
  },
  qtdDia:function(d){pend.q[d.id]=Math.max(0,pend.q[d.id]+(+d.n));desenhaVagasDia(C.occurrences(db,ui.month).filter(function(x){return x.key===pend.k})[0]);return false},
  salvaVagasDia:function(){
    var p=pend.k.split('@'),e=db.events.filter(function(x){return x.id===p[0]})[0],ov={},mudou=false;
    db.roles.forEach(function(r){if(pend.q[r.id]!==r.qty){ov[r.id]=pend.q[r.id];mudou=true}});
    e.over=e.over||{};if(mudou)e.over[p[1]]=ov;else delete e.over[p[1]];
    var mk=p[1].slice(0,7);
    C.syncSchedule(db,mk);
    modal('');
    gravar(setDoc('events',e.id,{over:e.over}).then(function(){return gravarMeses([mk])}).then(function(){
      return log('adm','Vagas ajustadas em '+C.fmtDia(p[1])+' ('+e.title+')');
    })).catch(function(){});
  },

  /* ----- adm: vagas ----- */
  qtd:function(d){
    var r=role(d.id);r.qty=Math.max(0,r.qty+(+d.n));
    mesesComEscala().forEach(function(m){C.syncSchedule(db,m)});
    gravar(setDoc('roles',d.id,{qty:r.qty}).then(function(){return gravarMeses(mesesComEscala())})).catch(function(){});
  },
  addVaga:function(){
    var n=val('vgnome');if(!n){toast('Informe a função.');return false}
    var id=novoId(),r={name:n,team:val('vgeq'),qty:Math.max(1,parseInt(val('vgq'),10)||1),ordem:db.roles.length};
    db.roles.push(Object.assign({id:id},r));
    mesesComEscala().forEach(function(m){C.syncSchedule(db,m)});
    gravar(setDoc('roles',id,r,false).then(function(){return gravarMeses(mesesComEscala())}).then(function(){
      return log('adm','Vaga criada: '+n);
    })).catch(function(){});
  },
  delVaga:function(d){pend=d;confirmar('Excluir esta vaga?','Ela sai de todas as escalas.','confirmaDelVaga','Excluir')},
  confirmaDelVaga:function(){
    var id=pend.id,r=role(id);
    db.roles=db.roles.filter(function(x){return x.id!==id});
    mesesComEscala().forEach(function(m){
      var s=db.months[m].schedule;
      Object.keys(s.slots||{}).forEach(function(k){delete s.slots[k][id]});
      C.validateLeaders(db,m);
    });
    modal('');
    gravar(delDoc('roles',id).then(function(){return gravarMeses(mesesComEscala())}).then(function(){
      return log('adm','Vaga excluída: '+(r?r.name:''));
    })).catch(function(){});
  },

  /* ----- adm: voluntários ----- */
  addVol:function(){
    var n=val('nvn'),dg=val('nvd').replace(/\D/g,'');
    if(!n||dg.length!==4){toast('Informe o nome e os 4 dígitos.');return false}
    if(db.volunteers.some(function(v){return C.norm(v.name)===C.norm(n)&&db.privado[v.id]===dg})){toast('Esse voluntário já está cadastrado.');return false}
    var id=novoId();
    gravar(salvarCadastro(id,{name:n,nick:val('nva'),active:true},dg).then(function(){
      ['nvn','nva','nvd'].forEach(function(x){if($(x))$(x).value=''});
      toast('Cadastrado.');return log('adm','Voluntário cadastrado: '+n);
    })).catch(function(){});
  },
  ativo:function(d){
    var v=vol(d.id),novo=v.active===false;
    gravar(salvarCadastro(d.id,{active:novo},null)).catch(function(){});
  },
  editVol:function(d){
    var v=vol(d.id);pend=d;
    modal('<h3>Editar voluntário</h3><label for="evn">Nome</label><input type="text" id="evn" value="'+esc(v.name)+'"><label for="eva">Apelido (opcional)</label><input type="text" id="eva" value="'+esc(v.nick||'')+'"><label for="evd">4 últimos dígitos</label><input type="text" id="evd" inputmode="numeric" maxlength="4" value="'+esc(db.privado[v.id]||'')+'">'+
      '<div class="grade2" style="margin-top:14px"><button class="btn" data-a="fechar">Cancelar</button><button class="btn pri" data-a="salvaVol">Salvar</button></div>'+
      '<button class="btn larga perigo" style="margin-top:10px" data-a="delVol">Excluir do cadastro</button>');
    return false;
  },
  salvaVol:function(){
    var n=val('evn'),dg=val('evd').replace(/\D/g,''),nick=val('eva');
    if(!n||dg.length!==4){toast('Informe o nome e os 4 dígitos.');return false}
    modal('');
    gravar(salvarCadastro(pend.id,{name:n,nick:nick},dg).then(function(){return log('adm','Cadastro alterado: '+n)})).catch(function(){});
  },
  delVol:function(){
    var id=pend.id,v=vol(id),antes=C.loginIndex(db.volunteers,db.privado);
    db.volunteers=db.volunteers.filter(function(x){return x.id!==id});
    var mesesAfetados=[];
    mesesComEscala().forEach(function(m){
      var s=db.months[m].schedule,mexeu=false;
      Object.keys(s.slots||{}).forEach(function(k){Object.keys(s.slots[k]).forEach(function(r){
        s.slots[k][r]=s.slots[k][r].map(function(x){if(x===id){mexeu=true;return null}return x});
      })});
      C.validateLeaders(db,m);
      if(mexeu)mesesAfetados.push(m);
    });
    modal('');
    gravar(salvarCadastro(id,null,null,true,antes).then(function(){return gravarMeses(mesesComEscala())}).then(function(){
      return log('adm','Voluntário excluído: '+(v?v.name:''));
    })).catch(function(){});
  },

  /* ----- adm: administradores ----- */
  addAdm:function(){
    var n=val('anome'),e=val('amail').toLowerCase();
    if(!n||e.indexOf('@')<1){toast('Informe nome e e-mail válidos.');return false}
    gravar(setDoc('invites',e,{name:n,createdAt:Date.now()},false).then(function(){
      ['anome','amail'].forEach(function(x){if($(x))$(x).value=''});
      toast('Convite registrado. Avise a pessoa para fazer o Primeiro login.');
      return log('adm','Adm convidado: '+n+' ('+e+')');
    })).catch(function(){});
  },
  delConvite:function(d){
    gravar(delDoc('invites',d.id).then(function(){return log('adm','Convite cancelado: '+d.id)})).catch(function(){});
  },
  delAdm:function(d){
    var a=db.admins.filter(function(x){return x.id===d.id})[0]||{};
    gravar(delDoc('admins',d.id)
      .then(function(){return a.email?delDoc('invites',String(a.email).toLowerCase()):null})
      .then(function(){return log('adm','Adm removido: '+(a.name||a.email||''))})).catch(function(){});
  }
};
function desenhaVagasDia(o){
  modal('<h3>Vagas em '+esc(C.fmtDia(o.date))+'</h3><p class="sub">'+esc(o.title)+'. Vale só para esta data.</p><ul class="lista">'+db.roles.map(function(r){
    return '<li><span class="cresce"><b>'+esc(r.name)+'</b>'+(r.team==='midia'?' <span class="tag">Mídias</span>':'')+'</span><span class="passo"><button data-a="qtdDia" data-id="'+r.id+'" data-n="-1" aria-label="Menos">−</button><b>'+pend.q[r.id]+'</b><button data-a="qtdDia" data-id="'+r.id+'" data-n="1" aria-label="Mais">+</button></span></li>'}).join('')+'</ul>'+
    '<div class="grade2" style="margin-top:14px"><button class="btn" data-a="fechar">Cancelar</button><button class="btn pri" data-a="salvaVagasDia">Salvar</button></div>');
}

/* ---------- render ---------- */
function render(){
  if(ui.falha){$('app').innerHTML='<div class="card"><h3>Não consegui carregar</h3><p class="sub">'+esc(ui.falha)+'</p></div>';return}
  if(!ui.pronto){$('app').innerHTML='<div class="card"><p class="sub">Carregando…</p></div>';$('rodape').innerHTML='';return}
  $('app').innerHTML=ui.view==='adm'?telaAdm():telaVol();
  $('rodape').innerHTML=ui.view==='adm'?'<a href="#voluntarios">Ir para a página dos voluntários</a>':'<a href="#adm">Área de adm</a>';
}
document.addEventListener('click',function(ev){
  var el=ev.target.closest('[data-a]');if(!el)return;
  var f=A[el.dataset.a];if(!f)return;
  if(el.dataset.a==='fecharFundo'&&ev.target!==el)return;
  var r=f(el.dataset,el,ev);
  if(r!==false)render();
});
document.addEventListener('change',function(ev){
  var el=ev.target.closest('select[data-a]');if(!el)return;
  var f=A[el.dataset.a];if(!f)return;
  var r=f(el.dataset,el,ev);
  if(r!==false)render();
});
document.addEventListener('keydown',function(ev){
  if(ev.key==='Enter'&&ev.target.tagName==='INPUT'){
    var b=ev.target.closest('.card,.modal');b=b&&b.querySelector('.btn.pri');if(b){ev.preventDefault();b.click()}
  }
  if(ev.key==='Escape')modal('');
});
window.addEventListener('hashchange',function(){ui.view=location.hash==='#adm'?'adm':'vol';ui.err='';render();window.scrollTo(0,0)});

/* ---------- app instalável ----------
   Android/Chrome mostra botão; iPhone precisa de instrução manual (Safari não
   tem aviso automático e o push só funciona depois de instalado na tela inicial). */
var promptInstalar=null;
function instalado(){
  try{
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone===true;
  }catch(e){return false}
}
function ehIOS(){
  var ua=navigator.userAgent||'';
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);
}
function mostrarInstalar(){
  var cx=$('instalar');if(!cx)return;
  if(instalado()||lembrado('escala-sem-instalar')==='1'){cx.classList.remove('on');return}
  var txt=$('instalarTxt'),btn=$('instalarBtn');
  if(promptInstalar){
    txt.innerHTML='<b>Instale o app</b> para abrir direto e, em breve, receber lembretes.';
    btn.hidden=false;
    cx.classList.add('on');
  }else if(ehIOS()){
    txt.innerHTML='<b>Instale o app:</b> toque em Compartilhar e depois em “Adicionar à Tela de Início”.';
    btn.hidden=true;
    cx.classList.add('on');
  }
}
window.addEventListener('beforeinstallprompt',function(ev){
  ev.preventDefault();promptInstalar=ev;mostrarInstalar();
});
window.addEventListener('appinstalled',function(){
  promptInstalar=null;
  var cx=$('instalar');if(cx)cx.classList.remove('on');
  toast('App instalado. Abra pelo ícone na tela inicial.');
});
document.addEventListener('click',function(ev){
  if(ev.target.closest('#instalarNao')){
    lembrar('escala-sem-instalar','1');
    var cx=$('instalar');if(cx)cx.classList.remove('on');
    return;
  }
  if(ev.target.closest('#instalarBtn')&&promptInstalar){
    var p=promptInstalar;promptInstalar=null;
    p.prompt();
    p.userChoice.then(function(r){
      if(r&&r.outcome==='accepted'){var cx=$('instalar');if(cx)cx.classList.remove('on')}
    }).catch(function(){});
  }
});
if('serviceWorker' in navigator){
  window.addEventListener('load',function(){
    navigator.serviceWorker.register('sw.js').catch(function(e){console.warn('sw',e)});
  });
}

/* ---------- partida ---------- */
async function carregarSDK(){
  var ultimo;
  for(const v of VERSOES_SDK){
    try{
      const base='https://www.gstatic.com/firebasejs/'+v+'/';
      const [app,au,st]=await Promise.all([
        import(base+'firebase-app.js'),
        import(base+'firebase-auth.js'),
        import(base+'firebase-firestore.js')
      ]);
      return Object.assign({},app,au,st,{__versao:v});
    }catch(e){ultimo=e}
  }
  throw ultimo||new Error('SDK');
}
(async function(){
  try{
    FB=await carregarSDK();
  }catch(e){
    console.error(e);
    ui.falha='Não consegui carregar o Firebase. Verifique a conexão e recarregue a página.';
    ui.pronto=true;render();return;
  }
  if(CONFIG_FIREBASE.apiKey==='COLE_AQUI'){
    ui.falha='Falta configurar o Firebase: copie config.example.js para config.js, preencha e rode python3 build.py.';
    ui.pronto=true;render();return;
  }
  var app;
  try{
    app=FB.initializeApp(CONFIG_FIREBASE);
    auth=FB.getAuth(app);
    fs=FB.getFirestore(app);
  }catch(e){
    console.error(e);
    ui.falha='Configuração do Firebase inválida.';ui.pronto=true;render();return;
  }
  setTimeout(mostrarInstalar,1200);
  FB.onAuthStateChanged(auth,function(user){
    if(!user){
      ui.admin=null;desassinarAdm();desassinarBase();
      FB.signInAnonymously(auth).catch(function(e){
        console.error(e);
        ui.falha='Não consegui conectar. Confira se o login Anônimo está ativado no Firebase.';
        ui.pronto=true;render();
      });
      return;
    }
    // Quem já entrou como voluntário neste aparelho continua com a sessão dele.
    var sessao=FB.getDoc(docRef('sessions',user.uid)).then(function(snap){
      if(snap.exists()){ui.volId=snap.data().vol;assinarBase()}
      else sairVolLocal();
    }).catch(function(){sairVolLocal()});
    var adm=user.isAnonymous?Promise.resolve(false):FB.getDoc(docRef('admins',user.uid)).then(function(snap){return snap.exists()}).catch(function(){return false});
    Promise.all([sessao,adm]).then(function(r){
      if(r[1]){ui.admin=user.uid;ui.admModo='entrar';ui.err='';assinarBase();assinarAdm()}
      else if(ui.admin!==user.uid){ui.admin=null;desassinarAdm()}
      ui.pronto=true;render();
    });
  });
  render();
})();
