"""Instalações antigas guardavam os 4 dígitos dentro de volunteers (visíveis
para qualquer visitante). Quando um adm abre o painel, eles devem migrar para
volPrivate, sumir de volunteers, e o voluntário deve conseguir entrar."""
import sys
from playwright.sync_api import sync_playwright
from comum import NUC, URL, ADM_EMAIL, servir, navegador, usar_fake
servir()
falhas = []
def ok(c, m):
    if not c: falhas.append(m); print('FALHA:', m)

SEED = """async (email) => {
  const m = await import('%s');
  const S = (c,i,d) => m.setDoc(m.doc(null,c,i), d, {merge:false});
  await S('invites', email, {name:'Adm Exemplo'});
  await S('volunteers','v1',{name:'Ana Souza',nick:'',phone4:'4321',active:true});
  await S('volunteers','v2',{name:'Bruno Lima',nick:'Bru',phone4:'8765',active:true});
}""" % NUC
LER = """async () => {
  const m = await import('%s'); const d = m.__store.docs;
  return {velhos: Object.keys(d).filter(k => k.startsWith('volunteers/') && d[k].phone4 != null).length,
          privados: Object.keys(d).filter(k => k.startsWith('volPrivate/')).length,
          fichas: Object.keys(d).filter(k => k.startsWith('volKeys/')).length};
}""" % NUC

with sync_playwright() as p:
    b = navegador(p)
    pg = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block').new_page()
    usar_fake(pg)
    pg.on('pageerror', lambda e: falhas.append('ERRO JS: ' + str(e)))
    pg.goto(URL); pg.wait_for_timeout(1200)
    pg.evaluate(SEED, ADM_EMAIL); pg.reload(); pg.wait_for_timeout(1200)

    # antes da migração o voluntário não entra (não existe ficha)
    pg.fill('#vnome', 'Ana'); pg.fill('#vdig', '4321'); pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(600)
    ok('Não encontrei' in pg.inner_text('#app'), 'sem migração o login deveria falhar')

    # adm entra pela primeira vez: a migração roda sozinha
    pg.evaluate("location.hash='#adm'"); pg.wait_for_timeout(300)
    pg.click('[data-a=modoAdm][data-m=primeiro]'); pg.wait_for_timeout(200)
    pg.fill('#pemail', ADM_EMAIL); pg.fill('#psenha', 'senha123'); pg.fill('#psenha2', 'senha123')
    pg.click('[data-a=criarSenha]'); pg.wait_for_timeout(1500)
    r = pg.evaluate(LER)
    ok(r['velhos'] == 0, 'os dígitos deveriam sair de volunteers: %s' % r)
    ok(r['privados'] == 2, 'os dígitos deveriam ir para volPrivate: %s' % r)
    ok(r['fichas'] >= 4, 'deveria criar as fichas de login: %s' % r)
    pg.click('[data-t=vols]'); pg.wait_for_timeout(300)
    ok('final 4321' in pg.inner_text('#app'), 'o adm continua vendo os dígitos')
    ok('protegidos' in pg.evaluate("""async () => { const m = await import('%s');
        return JSON.stringify(Object.values(m.__store.docs).map(x => x.text || '')); }""" % NUC), 'histórico registra a migração')

    # agora os dois entram
    pg.evaluate("location.hash='#voluntarios'"); pg.wait_for_timeout(300)
    pg.fill('#vnome', 'bru'); pg.fill('#vdig', '8765'); pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(700)
    ok('Olá, Bru' in pg.inner_text('#app'), 'login por apelido depois da migração')
    pg.click('[data-a=sairVol]'); pg.wait_for_timeout(400)
    pg.fill('#vnome', 'ana souza'); pg.fill('#vdig', '1111'); pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(600)
    ok('Não encontrei' in pg.inner_text('#app'), 'dígitos errados continuam barrados')
    b.close()

print(('%d FALHAS' % len(falhas)) if falhas else 'MIGRAÇÃO OK')
sys.exit(1 if falhas else 0)
