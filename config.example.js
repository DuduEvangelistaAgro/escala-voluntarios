/* ============================================================
   Configuração da sua instalação da Escala de Voluntários.

   1. Copie este arquivo para "config.js" (na mesma pasta).
   2. Troque os valores abaixo pelos do SEU projeto Firebase e da
      sua organização.
   3. Rode "python3 build.py".

   O config.js fica fora do Git (está no .gitignore), então os
   dados da sua instalação não vão parar no GitHub por engano.
   ============================================================ */

/* Copie do console do Firebase:
   Configurações do projeto → Seus apps → App da Web → "Configuração do SDK". */
const CONFIG_FIREBASE = {
  apiKey: "COLE_AQUI",
  authDomain: "seu-projeto.firebaseapp.com",
  projectId: "seu-projeto",
  storageBucket: "seu-projeto.firebasestorage.app",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000000000"
};

/* Como a sua organização aparece no app. */
const ORGANIZACAO = {
  nome: "Igreja Exemplo",           // topo da página e texto do WhatsApp
  ministerio: "Voluntários",        // linha de baixo, em destaque, no topo
  nomeApp: "Escala de Voluntários", // nome do app instalado e da aba do navegador
  nomeCurto: "Voluntários"          // nome embaixo do ícone no celular (curto!)
};
