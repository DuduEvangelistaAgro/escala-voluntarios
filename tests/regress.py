import re, sys
from playwright.sync_api import sync_playwright
from comum import FAKE, NUC, URL, ADM_EMAIL, SEMEAR_VOLUNTARIOS, servir, navegador, usar_fake, foto
servir()
falhas=[]
def ok(c,m):
    if not c: falhas.append(m); print('FALHA:',m)

SEED = """async () => {
  const m = await import('__NUC__');
  const S = (c,i,d) => m.setDoc(m.doc(null,c,i), d, {merge:false});
  await S('invites','__ADM__',{name:'Adm Exemplo'});
  await S('roles','r1',{name:'Recep\u00e7\u00e3o',team:'geral',qty:2,ordem:0});
  await S('events','e1',{title:'Culto de Domingo',date:'2026-12-06',time:'19:00',weekly:true,skip:[],over:{}});
  const n=Date.now();
  await S('months','2026-12',{openedAt:n-86400000,closesAt:n+4*86400000});
  return Object.keys(m.__store.docs).length;
}""".replace('__NUC__', NUC).replace('__ADM__', ADM_EMAIL)
VOLS=[{'id':'v%d'%i,'name':n,'phone4':'111%d'%i} for i,n in enumerate(['Ana Souza','Bruno Lima','Carla Dias','Diego Rocha','Elisa Prado'])]

LER = """async () => {
  const m = await import('%s');
  const doc = m.__store.docs['avail/2026-12'];
  return doc && doc.byVol ? Object.keys(doc.byVol).length : 0;
}""" % NUC

with sync_playwright() as p:
    b=navegador(p)
    ctx=b.new_context(viewport={'width':390,'height':844}, service_workers='block')
    pg=ctx.new_page()
    pg.route(re.compile(r'gstatic\.com/firebasejs/.*'),
      lambda r:r.fulfill(status=200,content_type='application/javascript',
        body=(FAKE if r.request.url==NUC else "export * from '%s';"%NUC)))
    pg.on('pageerror',lambda e:falhas.append('ERRO JS: '+str(e)))
    pg.on('console',lambda m:falhas.append('CONSOLE: '+m.text) if m.type=='error' else None)
    pg.goto(URL); pg.wait_for_timeout(1500)
    print('semeado:', pg.evaluate(SEED)); pg.evaluate(SEMEAR_VOLUNTARIOS, VOLS)
    pg.reload(); pg.wait_for_timeout(1800)

    for i,(nome,dig) in enumerate([('Ana','1110'),('Bruno','1111'),('Carla','1112')]):
        pg.fill('#vnome',nome); pg.fill('#vdig',dig)
        pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(700)
        pg.click('[data-a=todos][data-v="1"]'); pg.wait_for_timeout(250)
        pg.click('[data-a=salvarDisp]'); pg.wait_for_timeout(1300)
        n=pg.evaluate(LER)
        print('%d voluntário(s) salvaram -> %d resposta(s) no banco' % (i+1,n))
        ok(n==i+1,'deveriam existir %d respostas, existem %d'%(i+1,n))
        pg.click('[data-a=sairVol]'); pg.wait_for_timeout(500)

    pg.evaluate("location.hash='#adm'"); pg.wait_for_timeout(800)
    pg.click('[data-a=modoAdm][data-m=primeiro]'); pg.wait_for_timeout(400)
    pg.fill('#pemail',ADM_EMAIL);pg.fill('#psenha','senha123');pg.fill('#psenha2','senha123')
    pg.click('[data-a=criarSenha]'); pg.wait_for_timeout(1800)
    txt=pg.inner_text('#app')
    mm=re.search(r'(\d+) de (\d+) volunt', txt)
    print('card do adm:', mm.group(0) if mm else '(não achei)')
    ok(bool(mm) and mm.group(1)=='2','adm deveria dizer "2 de 5", veio: %s'%(mm.group(0) if mm else '?'))
    foto(pg, '60-regressao.png', full_page=True)

    # Regressão #7: edição do adm em uma vaga não pode apagar uma troca simultânea no banco
    pg.evaluate("""async () => {
      const m = await import('%s');
      const d = m.__store.docs['months/2026-12'];
      await m.setDoc(m.doc(null, 'months', '2026-12'), {
        openedAt: d.openedAt, closesAt: d.closesAt,
        schedule: { generatedAt: 1, published: true,
          slots: { 'e1@2026-12-06': { r1: ['v0', 'v1'] } },
          leaders: { 'e1@2026-12-06': 'v0' } }
      }, { merge: false });
    }""" % NUC)
    pg.wait_for_timeout(400)
    pg.click('[data-t=escala]'); pg.wait_for_timeout(300)
    while 'Dezembro 2026' not in pg.inner_text('.mes'):
        pg.click('[data-a=mes][data-n="1"]'); pg.wait_for_timeout(150)
    pg.evaluate("""async () => {
      const m = await import('%s');
      m.__store.docs['months/2026-12'].schedule.slots['e1@2026-12-06'].r1[1] = 'v2';
    }""" % NUC)
    pg.click('[data-a=editarVaga][data-k="e1@2026-12-06"][data-r="r1"][data-i="0"]')
    pg.wait_for_timeout(300)
    pg.click('[data-a=porNaVaga][data-v="v3"]')
    pg.wait_for_timeout(600)
    vagas = pg.evaluate("""async () => {
      const m = await import('%s');
      return m.__store.docs['months/2026-12'].schedule.slots['e1@2026-12-06'].r1;
    }""" % NUC)
    print('vagas apos adm + troca simultanea:', vagas)
    ok(vagas == ['v3', 'v2'], 'troca simultanea perdida: esperado [v3, v2], veio %r' % (vagas,))
    b.close()

print(('%d FALHAS'%len(falhas)) if falhas else 'REGRESSAO OK')
sys.exit(1 if falhas else 0)
