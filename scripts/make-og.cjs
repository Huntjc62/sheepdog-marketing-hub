// Makes site/img/og.jpg, the picture shown when a link to the website is shared (run: node scripts/make-og.cjs).
const {chromium}=require('playwright');const fs=require('fs');
const art=fs.readFileSync(require('path').join(__dirname,'..','brand','hero.svg'),'utf8');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:630}});
 await p.setContent(`<html><head><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@800&family=Inter:wght@500;600&display=swap" rel="stylesheet"></head>
 <body style="margin:0;width:1200px;height:630px;background:#2a2c7a;color:#fff;font-family:Inter,sans-serif;display:grid;grid-template-columns:600px 600px;align-items:center;overflow:hidden">
 <div style="padding:0 0 0 64px"><div style="display:flex;align-items:center;gap:16px;margin-bottom:34px">${fs.readFileSync(require('path').join(__dirname,'..','brand','sheepdog-logo-icon-gold.svg'),'utf8').replace('<svg ','<svg width="64" height="64" ')}<div><div style="font:800 34px/1 Archivo,sans-serif;letter-spacing:-.015em">Sheepdog</div><div style="font:600 12.4px/1 Inter,sans-serif;letter-spacing:.24em;color:#c9a845;margin-top:7px">MARKETING HUB</div></div></div>
 <div style="font:800 64px/1.04 Archivo,sans-serif;letter-spacing:-.01em">Your marketing, <span style="color:#c9a845">herded</span> into shape.</div>
 <div style="font-size:25px;color:#d6dbf5;margin-top:24px;line-height:1.4">Plans, training and real help for small UK businesses.</div></div>
 <div style="padding:0 40px 0 10px">${art.replace('<svg ','<svg style="width:100%;height:auto;border-radius:24px" ')}</div></body></html>`);
 await p.waitForTimeout(1500);await p.screenshot({path:require('path').join(__dirname,'..','site','img','og.jpg'),type:'jpeg',quality:85});await b.close()})();
