"""Peças comuns dos testes de navegador.

Os testes abrem o site de verdade (public/) num Chromium controlado pelo
Playwright, mas trocam o Firebase por um falso em memória (fake-firebase.js).
Nada vai para a internet e nenhum banco real é tocado.

Este arquivo também sobe sozinho um servidor local para a pasta public/.
"""
import functools
import http.server
import os
import pathlib
import re
import socket
import threading

AQUI = pathlib.Path(__file__).resolve().parent
RAIZ = AQUI.parent
FAKE = (AQUI / 'fake-firebase.js').read_text(encoding='utf-8')
NUC = 'https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js'
PORTA = int(os.environ.get('PORTA', '8777'))
URL = 'http://127.0.0.1:%d/' % PORTA
PRINTS = AQUI / 'prints'
ADM_EMAIL = 'adm@exemplo.com'
PROJETO = 'demo-escala'  # o mesmo projectId de tests/config.teste.js


def servir():
    """Serve public/ em 127.0.0.1:PORTA, a não ser que já tenha alguém servindo."""
    with socket.socket() as s:
        if s.connect_ex(('127.0.0.1', PORTA)) == 0:
            return
    class Silencioso(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    h = functools.partial(Silencioso, directory=str(RAIZ / 'public'))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORTA), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()


def navegador(p):
    """Abre o Chromium. Use a variável CHROME para apontar outro executável."""
    exe = os.environ.get('CHROME')
    return p.chromium.launch(executable_path=exe or None, args=['--no-sandbox'])


def usar_fake(pg):
    """Troca o SDK do Firebase pelo falso: um módulo real, os outros reexportam dele."""
    pg.route(re.compile(r'gstatic\.com/firebasejs/.*'),
             lambda r: r.fulfill(status=200, content_type='application/javascript',
                                 body=(FAKE if r.request.url == NUC else "export * from '%s';" % NUC)))


def foto(pg, nome, **kw):
    PRINTS.mkdir(exist_ok=True)
    pg.screenshot(path=str(PRINTS / nome), **kw)


# Cadastra voluntários direto no banco falso, do mesmo jeito que o painel do adm faz:
# nome em volunteers, dígitos em volPrivate e as "fichas" de login (hash) em volKeys.
SEMEAR_VOLUNTARIOS = """async (lista) => {
  const m = await import('%s');
  const S = (c, i, d) => m.setDoc(m.doc(null, c, i), d, {merge: false});
  const dig = {};
  for (const v of lista) {
    await S('volunteers', v.id, {name: v.name, nick: v.nick || '', active: true});
    await S('volPrivate', v.id, {phone4: v.phone4});
    dig[v.id] = v.phone4;
  }
  const idx = Core.loginIndex(lista.map(v => ({id: v.id, name: v.name, nick: v.nick, active: true})), dig);
  for (const t of Object.keys(idx)) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('%s|' + t));
    const h = [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
    await S('volKeys', h, {vols: idx[t]});
  }
}""" % (NUC, PROJETO)
