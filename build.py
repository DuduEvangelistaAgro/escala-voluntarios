#!/usr/bin/env python3
"""Monta o site em public/ a partir de src/ e do seu config.js.

O site inteiro e um unico arquivo HTML. src/_topo.html tem o <head>, o CSS
e o modulo Core (logica pura, entre /*CORE-START*/ e /*CORE-END*/);
src/_app.js tem a camada de interface e de dados (Firebase). O config.js
(copiado de config.example.js) entra no comeco do script.

Uso:
  python3 build.py                     # usa config.js
  python3 build.py --config outro.js   # usa outro arquivo de configuracao
"""
import argparse
import html
import json
import pathlib
import re
import sys

raiz = pathlib.Path(__file__).parent

ap = argparse.ArgumentParser(description='Gera public/index.html e public/manifest.webmanifest')
ap.add_argument('--config', default=str(raiz / 'config.js'), help='arquivo de configuracao (padrao: config.js)')
args = ap.parse_args()

cfg_path = pathlib.Path(args.config)
if not cfg_path.exists():
    sys.exit('Nao achei %s.\nCopie config.example.js para config.js e preencha com os dados do seu Firebase.' % cfg_path)
cfg = cfg_path.read_text(encoding='utf-8')
if re.search(r"""\bapiKey\s*:\s*(["'])COLE_AQUI\1""", cfg):
    print(f'Aviso: preencha a apiKey do Firebase em {cfg_path} antes de publicar o site.', file=sys.stderr)


def campo_org(nome):
    """Le um campo do objeto ORGANIZACAO no config (ex.: nome: "Igreja Exemplo")."""
    bloco = re.search(r'ORGANIZACAO\s*=\s*\{(.*?)\}', cfg, re.S)
    if not bloco:
        sys.exit('O config nao tem o bloco ORGANIZACAO. Compare com config.example.js.')
    m = re.search(r'\b' + nome + r'\s*:\s*"([^"]*)"', bloco.group(1))
    if not m:
        sys.exit('O config nao tem o campo ORGANIZACAO.%s. Compare com config.example.js.' % nome)
    return m.group(1)


org = {k: campo_org(k) for k in ('nome', 'ministerio', 'nomeApp', 'nomeCurto')}

topo = (raiz / 'src' / '_topo.html').read_text(encoding='utf-8')
for k, v in org.items():
    topo = topo.replace('{{%s}}' % k, html.escape(v))
app = (raiz / 'src' / '_app.js').read_text(encoding='utf-8')

saida = raiz / 'public' / 'index.html'
saida.write_text(topo + '\n<script type="module">\n' + cfg + '\n' + app + '\n</script>\n</body>\n</html>\n',
                 encoding='utf-8')
print('gerado', saida, saida.stat().st_size, 'bytes')

manifesto = json.loads((raiz / 'src' / 'manifest.webmanifest').read_text(encoding='utf-8'))
manifesto['name'] = org['nomeApp'] + ' · ' + org['nome']
manifesto['short_name'] = org['nomeCurto']
manifesto['description'] = org['nomeApp'] + ' · ' + org['nome'] + '.'
(raiz / 'public' / 'manifest.webmanifest').write_text(
    json.dumps(manifesto, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('gerado', raiz / 'public' / 'manifest.webmanifest')
