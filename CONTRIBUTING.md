# Como contribuir

Obrigado por querer ajudar! Este projeto é usado por voluntários de verdade, então
simplicidade e confiabilidade valem mais do que recursos novos.

## Jeitos de ajudar (nem todos envolvem código)

- **Contar que você usa:** abra uma issue dizendo onde e como usa. Ajuda muito.
- **Relatar um problema:** abra uma issue com o modelo "Problema". Prints ajudam
  (sem dados reais de pessoas!).
- **Sugerir uma ideia:** use o modelo "Ideia". Explique o problema que ela resolve.
- **Melhorar textos:** README, mensagens das telas e instruções de instalação.
- **Código:** comece pelas issues marcadas com `good first issue`.

## Preparando o ambiente

Você precisa de Python 3 e Node.js 20 ou mais novo (Node só para os testes).

```bash
git clone https://github.com/SEU-USUARIO/escala-voluntarios.git   # seu fork
cd escala-voluntarios
python3 build.py --config tests/config.teste.js
node tests/t.js
```

Para os testes de navegador e de regras, veja a seção **Testes** do README.
Você **não precisa** de um projeto Firebase para desenvolver: os testes usam um
Firebase falso.

## Regras da casa

1. **Não edite `public/index.html`.** Ele é gerado pelo `build.py`. Edite
   `src/_topo.html` ou `src/_app.js`.
2. **Lógica de escala vai no Core** (`src/_topo.html`, entre `/*CORE-START*/` e
   `/*CORE-END*/`), sem tocar em Firebase nem na tela, e com teste em `tests/t.js`.
3. **Mudou `firestore.rules`?** Adicione ou ajuste um teste em
   `tests/regras.test.mjs` e rode `npm run test:regras`.
4. **Mudou como o app grava no banco?** Confira se o Firebase falso
   (`tests/fake-firebase.js`) se comporta igual ao real.
5. **Nunca** coloque chaves, e-mails, telefones ou nomes reais em código, testes
   ou prints. Use `exemplo.com` e nomes inventados.
6. Textos da interface em português do Brasil, simples e diretos: quem usa nem
   sempre tem familiaridade com tecnologia.
7. Sem frameworks e sem etapas de build extras. O projeto é um HTML único de propósito.

## Enviando a contribuição

1. Faça um fork e crie um branch (`git checkout -b minha-melhoria`).
2. Faça a mudança e rode os testes.
3. Abra um pull request explicando **o que** mudou e **por quê**. Se mudou algo
   visível, anexe um print.

Os testes rodam automaticamente no GitHub em cada pull request.

## Convivência

Seja gentil e paciente. Muitas pessoas aqui estão fazendo a primeira contribuição
da vida. Críticas são sobre o código, nunca sobre a pessoa.
