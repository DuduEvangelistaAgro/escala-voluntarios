import re, sys
from playwright.sync_api import sync_playwright
from comum import FAKE, NUC, URL, ADM_EMAIL, SEMEAR_VOLUNTARIOS, servir, navegador, usar_fake, foto
servir()
falhas=[]
def ok(c,m):
    if not c: falhas.append(m); print('FALHA:',m)
SEED = """async () => {
  const m = await import('__NUC__');
  const S=(c,i,d)=>m.setDoc(m.doc(null,c,i),d,{merge:false});
  await S('invites','__ADM__',{name:'Adm Exemplo'});
  await S('roles','r1',{name:'Recepcao',team:'geral',qty:2,ordem:0});
  await S('events','e1',{title:'Culto de Domingo',date:'2026-12-06',time:'19:00',weekly:true,skip:[],over:{}});
  const n=Date.now();
  await S('months','2026-12',{openedAt:n-86400000,closesAt:n+4*86400000});
}""".replace('__NUC__',NUC).replace('__ADM__',ADM_EMAIL)
VOLS=[{'id':'v%d'%i,'name':n,'phone4':'111%d'%i} for i,n in enumerate(['Ana Souza','Bruno Lima','Carla Dias'])]
LER = """async () => {
  const m = await import('__NUC__');
  const d=(m.__store.docs['avail/2026-12']||{}).byVol||{};
  return Object.keys(d).map(k=>({id:k,dias:(d[k].days||[]).length,indisp:!!d[k].indisp}));
}""".replace('__NUC__',NUC)

with sync_playwright() as p:
    b=navegador(p)
    ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block')
    pg=ctx.new_page()
    pg.route(re.compile(r'gstatic\.com/firebasejs/.*'),
      lambda r:r.fulfill(status=200,content_type='application/javascript',
        body=(FAKE if r.request.url==NUC else "export * from '%s';"%NUC)))
    pg.on('pageerror',lambda e:falhas.append('ERRO JS: '+str(e)))
    pg.on('console',lambda m:falhas.append('CONSOLE: '+m.text) if m.type=='error' else None)
    pg.goto(URL); pg.wait_for_timeout(1500)
    pg.evaluate(SEED); pg.evaluate(SEMEAR_VOLUNTARIOS, VOLS); pg.reload(); pg.wait_for_timeout(1800)

    # Ana: marca indisponível
    pg.fill('#vnome','Ana'); pg.fill('#vdig','1110')
    pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(700)
    ok(pg.locator('[data-a=indispMes]').count()==1,'deveria existir o botão de indisponível')
    pg.click('[data-a=todos][data-v="1"]'); pg.wait_for_timeout(250)
    pg.click('[data-a=indispMes]'); pg.wait_for_timeout(350)
    ok(pg.locator('.dia.on:not(.nao)').count()==0,'marcar indisponível deveria desmarcar os dias')
    ok(pg.locator('[data-a=midia]').count()==0,'bloco de Mídias deveria sumir quando indisponível')
    foto(pg, '70-indisponivel.png', full_page=True)
    pg.click('[data-a=salvarDisp]'); pg.wait_for_timeout(1300)
    r=pg.evaluate(LER)
    ok(len(r)==1 and r[0]['indisp'] and r[0]['dias']==0,'Ana deveria ficar como indisponível, veio %s'%r)
    ok('não pode servir' in pg.inner_text('#app'),'tela deveria confirmar a indisponibilidade')
    pg.click('[data-a=sairVol]'); pg.wait_for_timeout(500)

    # Bruno: marca dias normalmente
    pg.fill('#vnome','Bruno'); pg.fill('#vdig','1111')
    pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(700)
    pg.click('[data-a=todos][data-v="1"]'); pg.wait_for_timeout(250)
    pg.click('[data-a=salvarDisp]'); pg.wait_for_timeout(1300)
    r=pg.evaluate(LER)
    ok(len(r)==2,'as duas respostas deveriam coexistir, veio %s'%r)
    bru=[x for x in r if x['dias']>0]
    ok(len(bru)==1 and not bru[0]['indisp'],'Bruno deveria ter dias e não estar indisponível')
    pg.click('[data-a=sairVol]'); pg.wait_for_timeout(500)

    # Ana volta e muda de ideia: clicar num dia tira o indisponível
    pg.fill('#vnome','Ana'); pg.fill('#vdig','1110')
    pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(700)
    ok(pg.locator('[data-a=indispMes].on').count()==1,'Ana deveria voltar com indisponível marcado')
    pg.locator('[data-a=dia]').first.click(); pg.wait_for_timeout(350)
    ok(pg.locator('[data-a=indispMes].on').count()==0,'clicar num dia deveria tirar o indisponível')
    pg.click('[data-a=salvarDisp]'); pg.wait_for_timeout(1300)
    r=pg.evaluate(LER)
    ana=[x for x in r if x['dias']==1]
    ok(len(ana)==1 and not ana[0]['indisp'],'Ana deveria virar disponível em 1 dia, veio %s'%r)
    pg.click('[data-a=sairVol]'); pg.wait_for_timeout(500)

    # volta a marcar indisponível para o adm ver
    pg.fill('#vnome','Ana'); pg.fill('#vdig','1110')
    pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(700)
    pg.click('[data-a=indispMes]'); pg.wait_for_timeout(300)
    pg.click('[data-a=salvarDisp]'); pg.wait_for_timeout(1300)
    pg.click('[data-a=sairVol]'); pg.wait_for_timeout(500)

    print('>>> STORE antes do adm:', pg.evaluate(LER))
    # adm
    pg.evaluate("location.hash='#adm'"); pg.wait_for_timeout(800)
    pg.click('[data-a=modoAdm][data-m=primeiro]'); pg.wait_for_timeout(400)
    pg.fill('#pemail',ADM_EMAIL);pg.fill('#psenha','senha123');pg.fill('#psenha2','senha123')
    pg.click('[data-a=criarSenha]'); pg.wait_for_timeout(1800)
    t=pg.inner_text('#app')
    mm=re.search(r'(\d+) de (\d+) volunt', t)
    print('card não responderam:', mm.group(0) if mm else '?')
    ok(bool(mm) and mm.group(1)=='1','só Carla deveria faltar responder, veio %s'%(mm.group(0) if mm else '?'))
    print('>>> TEXTO ADM (fim):', t[-400:].replace(chr(10),' | '))
    ok('NÃO PODEM SERVIR' in t.upper(),'adm deveria ver o card de indisponíveis')
    if 'NÃO PODEM SERVIR' in t.upper():
        ok('ANA SOUZA' in t.upper().split('NÃO PODEM SERVIR')[1][:200],'Ana deveria aparecer como indisponível')
    foto(pg, '71-adm-indisponivel.png', full_page=True)
    b.close()
print(('%d FALHAS'%len(falhas)) if falhas else 'INDISPONIVEL OK')
sys.exit(1 if falhas else 0)
