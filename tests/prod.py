import re, sys
from playwright.sync_api import sync_playwright
from comum import FAKE, NUC, URL, ADM_EMAIL, SEMEAR_VOLUNTARIOS, servir, navegador, usar_fake, foto
servir()

falhas = []
def ok(cond, msg):
    if not cond:
        falhas.append(msg); print('FALHA:', msg)

def montar(pg):
    usar_fake(pg)

with sync_playwright() as p:
    b = navegador(p)

    # ---------- 1. Abre o site com o Firebase falso ----------
    tmp = URL
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    pg = ctx.new_page()
    montar(pg)
    pg.on('pageerror', lambda e: falhas.append('ERRO JS: ' + str(e)))
    pg.on('console', lambda m: falhas.append('CONSOLE: ' + m.text) if m.type == 'error' and 'semconvite' not in m.text and 'Error: cred' not in m.text else None)
    pg.goto(tmp)
    pg.wait_for_timeout(500)

    # semeia o convite do primeiro adm (o que se cria à mão no console do Firebase)
    pg.evaluate("""async (email) => {
        const m = await import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js');
        m.__store.docs['invites/' + email] = {name:'Adm Exemplo', createdAt: Date.now()};
    }""", ADM_EMAIL)

    # ---------- 2. Voluntário sem cadastro ----------
    t = pg.inner_text('#app')
    ok('Entre para marcar' in t, 'deveria abrir a tela de entrada do voluntário; veio: ' + t[:120])

    # ---------- 3. Primeiro login do adm ----------
    pg.evaluate("location.hash='#adm'"); pg.wait_for_timeout(300)
    pg.click('[data-a=modoAdm][data-m=primeiro]'); pg.wait_for_timeout(200)
    pg.fill('#pemail', 'intruso@x.com'); pg.fill('#psenha', 'abcdef'); pg.fill('#psenha2', 'abcdef')
    pg.click('[data-a=criarSenha]'); pg.wait_for_timeout(500)
    ok('não foi convidado' in pg.inner_text('#app'), 'e-mail sem convite deveria ser recusado')
    ok(pg.evaluate("""async () => {
        const m = await import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js');
        return Object.keys(m.__store.users).length === 0;
    }"""), 'conta criada sem convite deveria ter sido apagada')

    pg.fill('#pemail', ADM_EMAIL); pg.fill('#psenha', 'senha123'); pg.fill('#psenha2', 'senha123')
    pg.click('[data-a=criarSenha]'); pg.wait_for_timeout(700)
    ok('Painel do adm' in pg.inner_text('#app'), 'primeiro login com convite deveria entrar')
    ok('para começar' in pg.inner_text('#app').lower(), 'deveria mostrar os primeiros passos')

    # ---------- 4. Cadastro: voluntários, vagas, cultos ----------
    pg.click('[data-t=vols]'); pg.wait_for_timeout(200)
    nomes = [('João Silva', 'Jota', '1111'), ('Ana Souza', '', '2222'), ('Pedro Lima', '', '3333'),
             ('Carla Mendes', '', '4444'), ('Lucas Rocha', '', '5555'), ('Beatriz Alves', '', '6666')]
    for n, a, d in nomes:
        pg.fill('#nvn', n); pg.fill('#nva', a); pg.fill('#nvd', d)
        pg.click('[data-a=addVol]'); pg.wait_for_timeout(180)
    ok(pg.locator('[data-a=editVol]').count() == len(nomes), 'deveria ter %d voluntários' % len(nomes))

    pg.click('[data-t=vagas]'); pg.wait_for_timeout(200)
    for f, eq, q in [('Recepção', 'geral', '2'), ('Kids', 'geral', '1'), ('Projeção', 'midia', '1')]:
        pg.fill('#vgnome', f); pg.select_option('#vgeq', eq); pg.fill('#vgq', q)
        pg.click('[data-a=addVaga]'); pg.wait_for_timeout(180)
    ok(pg.locator('[data-a=delVaga]').count() == 3, 'deveria ter 3 vagas')

    pg.click('[data-t=cultos]'); pg.wait_for_timeout(200)
    pg.fill('#ctit', 'Culto de Domingo'); pg.fill('#cdata', '2026-12-06'); pg.fill('#chora', '19:00')
    pg.click('#crep'); pg.click('[data-a=addCulto]'); pg.wait_for_timeout(300)
    pg.fill('#ctit', 'Culto de Quarta'); pg.fill('#cdata', '2026-12-02'); pg.fill('#chora', '19:30')
    pg.click('#crep'); pg.click('[data-a=addCulto]'); pg.wait_for_timeout(300)
    ok(pg.locator('[data-a=delCulto]').count() == 2, 'deveria ter 2 cultos')

    # ---------- 5. Abrir seleção de dezembro ----------
    pg.click('[data-t=escala]'); pg.wait_for_timeout(250)
    while 'Dezembro 2026' not in pg.inner_text('.mes'):
        pg.click('[data-a=mes][data-n="1"]'); pg.wait_for_timeout(150)
    pg.click('[data-a=abrirMes]'); pg.wait_for_timeout(400)
    ok('Aberta' in pg.inner_text('#app'), 'seleção deveria ficar aberta')
    foto(pg, '40-adm-escala.png', full_page=True)

    # ---------- 6. Voluntário marca disponibilidade ----------
    pg.evaluate("location.hash='#voluntarios'"); pg.wait_for_timeout(300)
    pg.fill('#vnome', 'jota'); pg.fill('#vdig', '1111')
    pg.click('[data-a=entrarVol]'); pg.wait_for_timeout(300)
    ok('Olá, Jota' in pg.inner_text('#app'), 'login por apelido deveria funcionar')
    pg.click('[data-a=todos][data-v="1"]'); pg.wait_for_timeout(150)
    pg.click('[data-a=midia]'); pg.wait_for_timeout(150)
    pg.click('[data-a=salvarDisp]'); pg.wait_for_timeout(600)
    ok('Disponibilidade salva' in pg.inner_text('#app'), 'deveria confirmar que salvou')
    gravado = pg.evaluate("""async () => {
        const m = await import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js');
        const d = m.__store.docs['avail/2026-12'];
        return d ? Object.values(d.byVol)[0].days.length : -1;
    }""")
    ok(gravado == 9, 'deveria gravar 9 dias de dezembro, gravou %s' % gravado)

    # outros voluntários respondem (direto no banco, para ir rápido)
    pg.evaluate("""async () => {
        const m = await import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js');
        const vols = Object.keys(m.__store.docs).filter(k=>k.startsWith('volunteers/')).map(k=>k.slice(11));
        const dias = Object.keys(m.__store.docs).filter(k=>k.startsWith('events/')).map(k=>k.slice(7));
        const ocs=[]; const d0=new Date(2026,11,1);
        for(let i=1;i<=31;i++){const d=new Date(2026,11,i);
          if(d.getDay()===0)ocs.push(dias[0]+'@2026-12-'+String(i).padStart(2,'0'));
          if(d.getDay()===3)ocs.push(dias[1]+'@2026-12-'+String(i).padStart(2,'0'));}
        const by = m.__store.docs['avail/2026-12'].byVol;
        vols.forEach((v,i)=>{ if(!by[v]) by[v]={days:ocs,midia:i%2===0,respondedAt:Date.now(),updatedAt:Date.now()}; });
        await m.setDoc(m.doc(null,'avail','2026-12'),{byVol:by},{merge:true});
    }""")
    pg.reload(); pg.wait_for_timeout(700)

    # ---------- 7. Gerar, revisar e publicar ----------
    pg.evaluate("location.hash='#adm'"); pg.wait_for_timeout(400)
    pg.click('[data-t=escala]'); pg.wait_for_timeout(300)
    while 'Dezembro 2026' not in pg.inner_text('.mes'):
        pg.click('[data-a=mes][data-n="1"]'); pg.wait_for_timeout(150)
    pg.click('[data-a=encerrarMes]'); pg.wait_for_timeout(400)
    pg.click('[data-a=gerar]'); pg.wait_for_timeout(800)
    coroas = pg.locator('.chip.rei').count()
    ok(coroas == 9, 'deveria ter 9 líderes (um por culto), tem %d' % coroas)
    persistido = pg.evaluate("""async () => {
        const m = await import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js');
        const s = m.__store.docs['months/2026-12'].schedule;
        return {slots:Object.keys(s.slots).length, lideres:Object.values(s.leaders).filter(Boolean).length};
    }""")
    ok(persistido['slots'] == 9 and persistido['lideres'] == 9,
       'escala deveria ir pro banco com 9 cultos e 9 líderes: %s' % persistido)

    # trocar uma pessoa de vaga
    pg.locator('[data-a=editarVaga]').first.click(); pg.wait_for_timeout(300)
    pg.locator('[data-a=porNaVaga]').first.click(); pg.wait_for_timeout(500)
    ok(pg.locator('.modal').count() == 0, 'modal deveria fechar após trocar')

    pg.click('[data-a=publicar]'); pg.wait_for_timeout(500)
    pub = pg.evaluate("""async () => {
        const m = await import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js');
        return m.__store.docs['months/2026-12'].schedule.published === true;
    }""")
    ok(pub, 'publicar deveria gravar published=true')
    pg.click('[data-t=inicio]'); pg.wait_for_timeout(300)
    foto(pg, '41-adm-inicio.png', full_page=True)
    hist = pg.inner_text('#app')
    ok('hist' in hist.lower() and 'Escala de Dezembro 2026 gerada' in hist, 'histórico deveria registrar a geração')

    # ---------- 8. Voluntário vê a escala e pede troca ----------
    pg.evaluate("location.hash='#voluntarios'"); pg.wait_for_timeout(400)
    pg.click('text=Minha escala'); pg.wait_for_timeout(400)
    n_trocas = pg.locator('[data-a=pedirTroca]').count()
    ok(n_trocas > 0, 'voluntário deveria ver dias com botão de troca')
    foto(pg, '42-vol-minha.png', full_page=True)
    if n_trocas:
        antes = pg.evaluate("""async () => {
            const m = await import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js');
            return JSON.stringify(m.__store.docs['months/2026-12'].schedule.slots);
        }""")
        pg.locator('[data-a=pedirTroca]').first.click(); pg.wait_for_timeout(300)
        pg.click('[data-a=confirmaTroca]'); pg.wait_for_timeout(800)
        depois = pg.evaluate("""async () => {
            const m = await import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js');
            return JSON.stringify(m.__store.docs['months/2026-12'].schedule.slots);
        }""")
        ok(antes != depois, 'a troca deveria alterar a escala no banco')
        t = pg.inner_text('#toast')
        ok('assumiu a vaga' in t or 'em aberto' in t, 'deveria avisar o resultado da troca; veio: ' + t)

    pg.click('text=Escala geral'); pg.wait_for_timeout(400)
    ok(pg.locator('.chip').count() > 0, 'escala geral deveria aparecer para o voluntário')

    # ---------- 9. Convite de outro adm ----------
    pg.evaluate("location.hash='#adm'"); pg.wait_for_timeout(400)
    pg.click('[data-t=adms]'); pg.wait_for_timeout(300)
    pg.fill('#anome', 'Maria Tereza'); pg.fill('#amail', 'mariatereza@exemplo.com')
    pg.click('[data-a=addAdm]'); pg.wait_for_timeout(500)
    ok('aguardando primeiro login' in pg.inner_text('#app'), 'convite deveria aparecer como pendente')
    foto(pg, '43-adms.png', full_page=True)

    # ---------- 10. Sair e entrar de novo com senha ----------
    pg.click('[data-a=sairAdm]'); pg.wait_for_timeout(600)
    ok('Área de adm' in pg.inner_text('#app'), 'deveria voltar para a tela de login')
    pg.fill('#aemail', ADM_EMAIL); pg.fill('#asenha', 'errada')
    pg.click('[data-a=entrarAdm]'); pg.wait_for_timeout(500)
    ok('incorreto' in pg.inner_text('#app'), 'senha errada deveria avisar')
    pg.fill('#aemail', ADM_EMAIL); pg.fill('#asenha', 'senha123')
    pg.click('[data-a=entrarAdm]'); pg.wait_for_timeout(700)
    ok('Painel do adm' in pg.inner_text('#app'), 'login com a senha certa deveria entrar')

    # ---------- 11. Recarregar mantém tudo ----------
    pg.reload(); pg.wait_for_timeout(900)
    ok('Painel do adm' in pg.inner_text('#app'), 'sessão do adm deveria sobreviver ao recarregar')

    b.close()

print('\n'.join(falhas))
print(('%d FALHAS' % len(falhas)) if falhas else 'TODOS OS TESTES DO SISTEMA PASSARAM')
sys.exit(1 if falhas else 0)
