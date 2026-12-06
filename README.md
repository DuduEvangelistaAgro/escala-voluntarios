# Escala de Voluntários

[![Testes](https://github.com/DuduEvangelistaAgro/escala-voluntarios/actions/workflows/testes.yml/badge.svg)](https://github.com/DuduEvangelistaAgro/escala-voluntarios/actions/workflows/testes.yml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

Sistema gratuito e de código aberto para montar a **escala mensal de voluntários**
de igrejas, ministérios e ONGs. Funciona no celular, pode ser instalado como app
e roda no plano gratuito do Firebase, sem servidor próprio.

Nasceu para resolver um problema real: o ministério de voluntários de uma igreja
pequena montava a escala à mão, por mensagens no WhatsApp. Hoje cada voluntário
marca os dias em que pode servir e o sistema monta a escala sozinho.

<p align="center">
  <img src="docs/prints/42-vol-minha.png" width="230" alt="Tela do voluntário: os próximos dias em que vai servir">
  <img src="docs/prints/40-adm-escala.png" width="230" alt="Painel do adm: abrir a seleção do mês">
  <img src="docs/prints/41-adm-inicio.png" width="230" alt="Painel do adm: escala da semana pronta para o WhatsApp">
</p>

<sub>Prints com dados fictícios.</sub>

## O que ele faz

**Para o voluntário** (entra com o primeiro nome ou apelido + os 4 últimos dígitos do celular):

- marca em quais cultos ou eventos do mês pode servir, ou que não pode servir no mês;
- diz se também serve na equipe de Mídias naquele mês;
- vê a própria escala e a escala geral;
- pede troca até 3 dias antes: o sistema passa a vaga para outro voluntário disponível e avisa o adm.

**Para o administrador** (entra com e-mail e senha):

- cadastra voluntários, cultos (avulsos ou semanais) e vagas (Recepção, Kids, Projeção...);
- abre a seleção do mês por 4 dias, encerra ou reabre;
- gera a escala automaticamente, evitando a mesma pessoa em cultos seguidos e
  dividindo as vagas por igual;
- sorteia um "líder da noite" entre quem está escalado;
- ajusta qualquer vaga à mão, com alertas (vaga em aberto, culto seguido, fora da disponibilidade);
- copia a escala da semana ou do mês em texto pronto para colar no WhatsApp;
- vê quem ainda não respondeu e o histórico de tudo que aconteceu;
- convida outros administradores.

Também funciona como app instalável (PWA) no Android e no iPhone.

## Como funciona por dentro

É uma página única, sem framework e sem servidor:

- **Site:** um arquivo `public/index.html`, gerado pelo `build.py` a partir de
  `src/_topo.html` (visual e regras da escala) + `src/_app.js` (telas e Firebase) +
  o seu `config.js`.
- **Banco e login:** Firebase (Firestore + Authentication), plano gratuito Spark.
- **Hospedagem:** qualquer hospedagem de site estático. Usamos o Cloudflare Pages.

```
config.example.js    modelo de configuração (copie para config.js)
build.py             monta o site em public/
src/_topo.html       <head>, CSS e o módulo Core (lógica pura da escala)
src/_app.js          telas, ações e acesso ao Firebase
src/manifest.webmanifest  modelo do manifesto do app instalável
firestore.rules      regras de segurança do banco
public/              o que vai para a hospedagem (ícones, service worker)
design/              desenhos (SVG) dos ícones e o script que gera os PNGs
tests/               testes automáticos
```

O **Core** fica em `src/_topo.html`, entre `/*CORE-START*/` e `/*CORE-END*/`. Ele
não conhece Firebase nem a tela: recebe os dados e devolve a escala. Por isso é
fácil de testar.

## Instalação para a sua organização

Você vai precisar de: uma conta Google (para o Firebase), Python 3 e um lugar
para hospedar o site (o Cloudflare Pages é gratuito). Não precisa saber programar,
mas precisa seguir os passos com calma.

### 1. Crie o projeto no Firebase

1. Entre em <https://console.firebase.google.com> e crie um projeto (pode desativar o Google Analytics).
2. Em **Authentication → Método de login**, ative **Anônimo** e **E-mail/senha**.
3. Em **Firestore Database**, crie o banco em **modo de produção**. Para quem está
   no Brasil, a região `southamerica-east1` (São Paulo) é a mais rápida.
4. Na aba **Regras** do Firestore, apague o que estiver lá, cole todo o conteúdo do
   arquivo [`firestore.rules`](firestore.rules) e clique em **Publicar**.
5. Em **Configurações do projeto → Seus apps**, adicione um **App da Web**. O
   Firebase mostra um bloco `firebaseConfig`: deixe essa tela aberta.

### 2. Configure e monte o site

```bash
git clone https://github.com/DuduEvangelistaAgro/escala-voluntarios.git
cd escala-voluntarios
cp config.example.js config.js
```

Abra o `config.js` num editor de texto e:

- cole os valores do `firebaseConfig` em `CONFIG_FIREBASE`;
- troque o nome da organização em `ORGANIZACAO`.

Depois monte o site:

```bash
python3 build.py
```

Para trocar os logos, substitua `public/assets/logo-organizacao.png` e
`public/assets/logo-ministerio.png` (os ícones do app ficam na mesma pasta).

### 3. Teste no seu computador

```bash
cd public
python3 -m http.server 8000
```

Abra <http://localhost:8000>. A tela de entrada do voluntário deve aparecer.

### 4. Crie o primeiro administrador

O primeiro adm é criado à mão, uma única vez:

1. No Firestore, crie a coleção `invites` com um documento cujo **ID é o seu
   e-mail em letras minúsculas**, com um campo `name` (texto) com o seu nome.
2. No site, toque em **Área de adm → Primeiro login**, digite esse e-mail e crie uma senha.

Pronto. Os próximos administradores você convida pela aba **Adms** do painel.

### 5. Publique

Com o Cloudflare Pages:

```bash
cd public && zip -r ../site.zip .
```

No painel do Cloudflare: **Workers & Pages → Criar → Pages → Enviar ativos**, dê um
nome ao projeto e envie o `site.zip`. Para atualizar depois, use **Deployments →
Create deployment** no mesmo projeto.

Qualquer outra hospedagem estática serve (Firebase Hosting, Netlify, GitHub Pages).
O site precisa estar em **HTTPS** (todas essas já usam), porque o login do
voluntário usa a criptografia do navegador.

A cada atualização, mude a `VERSAO` no começo do `public/sw.js`. Quem está com o
app aberto continua na versão antiga até fechar e abrir de novo.

### Primeiro uso

No painel do adm, cadastre os voluntários, as vagas e os cultos. Depois abra a
seleção do mês na aba **Escala** e mande o link no grupo. Quando o prazo acabar,
gere a escala, revise e publique.

## Segurança e privacidade

O sistema guarda nomes de pessoas, então foi pensado para expor o mínimo:

- Abrir o link não dá acesso a nada. Para ler a escala é preciso ser adm ou ter
  entrado como voluntário (nome + 4 dígitos).
- Os 4 dígitos de cada voluntário ficam numa coleção que só o adm lê. Para o
  login, o banco guarda apenas um resumo criptográfico (hash SHA-256) de
  "nome + dígitos", e não permite listar esses resumos: só conferir um por vez.
- Cada voluntário só altera a própria disponibilidade. Na escala, ele só mexe nas
  vagas de um mês já publicado (é o que permite o pedido de troca).
- As regras estão em [`firestore.rules`](firestore.rules) e têm testes próprios
  rodando no emulador oficial do Firebase.
- A chave `apiKey` do Firebase não é segredo: ela vai para o navegador de qualquer
  forma. Quem protege os dados são as regras.

**Limites conhecidos, ditos com honestidade:**

- 4 dígitos são só 10 mil combinações. Alguém que saiba o nome de um voluntário e
  tente muitas vezes consegue adivinhar. Bloquear tentativas exige um servidor
  (Cloud Functions), que não existe no plano gratuito. O estrago possível é
  limitado: marcar a disponibilidade daquela pessoa ou pedir troca em nome dela.
- Um voluntário logado, com conhecimento técnico, consegue mexer nas vagas de uma
  escala publicada fora do fluxo normal. O adm vê as mudanças no histórico.
- O plano gratuito do Firebase **não faz backup**. Ainda não existe exportação
  dos dados dentro do app (veja as issues).

Achou um problema de segurança? Veja [SECURITY.md](SECURITY.md).

### Atualizando uma instalação antiga

Versões antigas guardavam os 4 dígitos junto com o nome do voluntário, visíveis
para qualquer visitante. Depois de publicar as novas regras e o novo site, **um
adm precisa abrir o painel uma vez**: o próprio app move os dígitos para o lugar
protegido. Até isso acontecer, os voluntários não conseguem entrar.

## Testes

```bash
python3 build.py --config tests/config.teste.js   # monta o site com a config de teste
node tests/t.js                                   # lógica da escala (sem navegador)

pip install playwright && python3 -m playwright install chromium
python3 tests/prod.py        # fluxo completo: adm, cadastro, escala, troca
python3 tests/regress.py     # vários voluntários respondendo em sequência
python3 tests/indisp.py      # "não posso servir neste mês"
python3 tests/migracao.py    # atualização de instalações antigas
python3 tests/pwa.py         # app instalável e offline

npm install
npm run test:regras          # regras de segurança no emulador (precisa de Java 11+)
```

Os testes de navegador sobem o site sozinhos e trocam o Firebase por um falso em
memória (`tests/fake-firebase.js`): não usam a internet nem tocam em banco real.
Os prints ficam em `tests/prints/`.

**O Firebase falso precisa imitar o real até nos detalhes.** Uma versão antiga
tratava `setDoc({campo: {}}, {merge: true})` como "não faz nada", mas o Firestore
real **apaga** o conteúdo do campo. Isso escondeu um bug em que cada resposta de
voluntário apagava as dos outros. Ao mexer no falso, confira na documentação do Firestore.

## Como contribuir

Contribuições são muito bem-vindas, inclusive de quem está começando. Veja o
[CONTRIBUTING.md](CONTRIBUTING.md) e as issues marcadas com
[`good first issue`](../../issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).

Usa o sistema na sua igreja ou ONG? Conte numa issue: isso ajuda a decidir o que
melhorar primeiro.

## Licença

[MIT](LICENSE): pode usar, copiar, modificar e distribuir, inclusive em projetos
comerciais, desde que mantenha o aviso de copyright.
