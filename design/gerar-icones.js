// Gera os ícones PNG a partir dos SVGs desta pasta.
// Uso (dentro de design/): npm i playwright && mkdir -p out && node gerar-icones.js
// Depois copie os arquivos de out/ para public/assets/.
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage();
const jobs=[['icone.svg',512,512,'icon-512.png'],['icone.svg',192,192,'icon-192.png'],['icone.svg',180,180,'apple-touch-icon.png'],['icone.svg',160,160,'logo-ministerio.png'],['mascaravel.svg',512,512,'icon-maskable-512.png'],['organizacao.svg',150,210,'logo-organizacao.png']];
for(const [f,w,h,o] of jobs){await p.setViewportSize({width:w,height:h});await p.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="data:image/svg+xml;base64,${fs.readFileSync(f).toString('base64')}" width="${w}" height="${h}">`);await p.screenshot({path:'out/'+o,omitBackground:true});}
await b.close()})();
