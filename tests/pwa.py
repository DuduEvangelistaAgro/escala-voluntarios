import re, sys
from playwright.sync_api import sync_playwright
from comum import FAKE, NUC, URL, ADM_EMAIL, SEMEAR_VOLUNTARIOS, servir, navegador, usar_fake, foto
servir()
falhas=[]
def ok(c,m):
    if not c: falhas.append(m); print('FALHA:',m)

with sync_playwright() as p:
    b=navegador(p)

    # --- Android/Chrome ---
    ctx=b.new_context(viewport={'width':390,'height':844})
    pg=ctx.new_page()
    pg.route(re.compile(r'gstatic\.com/firebasejs/.*'),
             lambda r:r.fulfill(status=200,content_type='application/javascript',
                                body=(FAKE if r.request.url==NUC else "export * from '%s';"%NUC)))
    errs=[]
    pg.on('pageerror',lambda e:errs.append('ERRO JS: '+str(e)))
    pg.on('console',lambda m:errs.append('CONSOLE: '+m.text) if m.type=='error' else None)
    pg.goto(URL); pg.wait_for_timeout(2500)

    sw=pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>!!r)")
    ok(sw,'service worker deveria registrar')
    man=pg.evaluate("""fetch('manifest.webmanifest').then(r=>r.json())""")
    ok(man.get('display')=='standalone','display deveria ser standalone')
    ok(len(man.get('icons',[]))==3,'deveria ter 3 ícones')
    ok(any(i.get('purpose')=='maskable' for i in man['icons']),'deveria ter ícone maskable')
    for ic in man['icons']:
        st=pg.evaluate("fetch('%s').then(r=>r.status)"%ic['src'])
        ok(st==200,'ícone %s deveria carregar (veio %s)'%(ic['src'],st))

    # o app continua funcionando
    t=pg.inner_text('#app')
    ok('Entre para marcar' in t,'app deveria carregar normal; veio: '+t[:80])
    ok(not pg.locator('#instalar.on').count(),'sem beforeinstallprompt e sem iOS, não deve aparecer convite')
    ctx.close()

    # --- iPhone ---
    ios=b.new_context(viewport={'width':390,'height':844},
        user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')
    pi=ios.new_page()
    pi.route(re.compile(r'gstatic\.com/firebasejs/.*'),
             lambda r:r.fulfill(status=200,content_type='application/javascript',
                                body=(FAKE if r.request.url==NUC else "export * from '%s';"%NUC)))
    pi.on('pageerror',lambda e:errs.append('ERRO JS iOS: '+str(e)))
    pi.goto(URL); pi.wait_for_timeout(2500)
    ok(pi.locator('#instalar.on').count()==1,'no iPhone deveria aparecer a instrução de instalar')
    txt=pi.inner_text('#instalarTxt')
    ok('Tela de Início' in txt,'instrução do iPhone deveria citar Tela de Início; veio: '+txt)
    ok(pi.locator('#instalarBtn').is_hidden(),'no iPhone não deve ter botão Instalar')
    foto(pi, '50-instalar-ios.png')
    # dispensar guarda a escolha
    pi.click('#instalarNao'); pi.wait_for_timeout(300)
    ok(pi.locator('#instalar.on').count()==0,'dispensar deveria esconder')
    pi.reload(); pi.wait_for_timeout(2500)
    ok(pi.locator('#instalar.on').count()==0,'dispensado deveria continuar escondido após recarregar')
    ios.close()

    # --- offline: a casca abre ---
    ctx2=b.new_context(viewport={'width':390,'height':844})
    p2=ctx2.new_page()
    p2.route(re.compile(r'gstatic\.com/firebasejs/.*'),
             lambda r:r.fulfill(status=200,content_type='application/javascript',
                                body=(FAKE if r.request.url==NUC else "export * from '%s';"%NUC)))
    p2.goto(URL); p2.wait_for_timeout(2500)
    ctx2.set_offline(True)
    p2.reload(); p2.wait_for_timeout(2000)
    corpo=p2.inner_text('body')
    ok('Voluntários' in corpo,'offline deveria ao menos abrir a casca do app; veio: '+corpo[:100])
    foto(p2, '51-offline.png')
    ctx2.close()
    b.close()

print('\n'.join(errs[:6]))
print(('%d FALHAS'%len(falhas)) if falhas else 'APP INSTALÁVEL: TODOS OS TESTES PASSARAM')
sys.exit(1 if falhas else 0)
