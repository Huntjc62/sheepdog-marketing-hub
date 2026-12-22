// Makes the logo PNGs and the LinkedIn banner in brand/ (run: node scripts/make-brand.cjs; needs Playwright).
const {chromium}=require('playwright');const fs=require('fs');
const OUT=require('path').join(__dirname,'..','brand');
const path=require('path');const art=fs.readFileSync(path.join(__dirname,'..','brand','hero.svg'),'utf8');
const mark=(fill='#2a2c7a')=>`<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><circle cx="20" cy="20" r="19" fill="${fill}"/><path d="M9 13l5 6-1 5c1 6 5 9 7 9s6-3 7-9l-1-5 5-6-7 2c-2-1-6-1-8 0z" fill="#0c0d14"/><path d="M18 15h4l1 9c0 3-1 6-3 6s-3-3-3-6z" fill="#fff"/><circle cx="20" cy="28" r="2" fill="#0c0d14"/><circle cx="15.5" cy="21" r="1.4" fill="#c9a845"/><circle cx="24.5" cy="21" r="1.4" fill="#c9a845"/></svg>`;
const fonts='<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@700;800&family=Inter:wght@500;600&display=swap" rel="stylesheet">';
(async()=>{const b=await chromium.launch();
 const render=async(name,w,h,body,{scale=1,transparent=false}={})=>{const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:scale});
  await p.setContent(`<html><head>${fonts}<style>html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;${transparent?'background:transparent':''}}*{box-sizing:border-box}</style></head><body>${body}</body></html>`);
  await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
  const el=await p.$('[data-fit]');await (el||p).screenshot({path:`${OUT}/${name}`,omitBackground:transparent});await p.close();console.log('saved',name,w*scale+'x'+h*scale)};
 // 1. the mark on its own, transparent, large
 await render('sheepdog-logo-mark-1024.png',512,512,`<div style="width:512px;height:512px">${mark().replace('<svg ','<svg width="512" height="512" ')}</div>`,{scale:2,transparent:true});
 // 2. LinkedIn / social profile logo: square, solid background
 await render('sheepdog-logo-square-400.png',400,400,`<div style="width:400px;height:400px;background:#2a2c7a;display:grid;place-items:center">${mark('#c9a845').replace('<svg ','<svg width="320" height="320" ')}</div>`,{scale:1});
 await render('sheepdog-logo-square-1200.png',400,400,`<div style="width:400px;height:400px;background:#2a2c7a;display:grid;place-items:center">${mark('#c9a845').replace('<svg ','<svg width="320" height="320" ')}</div>`,{scale:3});
 // 3. full logo with the name, transparent: for light and for dark backgrounds
 const word=(ink)=>`<div data-fit style="display:inline-flex;align-items:center;gap:22px;padding:20px 24px;height:140px;font:800 46px/1 Archivo,sans-serif;color:${ink};letter-spacing:-.01em;white-space:nowrap">${mark().replace('<svg ','<svg width="100" height="100" style="flex:none" ')}<span>The Sheepdog<br>Marketing Hub</span></div>`;
 await render('sheepdog-logo-full-on-light.png',700,140,word('#0c0d14'),{scale:3,transparent:true});
 await render('sheepdog-logo-full-on-dark.png',700,140,word('#ffffff'),{scale:3,transparent:true});
 // 4. LinkedIn company cover 1128x191 (supplied at 2x for sharpness). Logo overlaps bottom-left on desktop: keep it clear.
 const banner=`<div style="position:relative;width:1128px;height:191px;background:linear-gradient(100deg,#1d1f5e 0%,#2a2c7a 55%,#33378f 100%);color:#fff;font-family:Inter,sans-serif;overflow:hidden">
  <div style="position:absolute;right:-20px;bottom:-58px;width:430px;-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 34%);mask-image:linear-gradient(90deg,transparent 0,#000 34%)">${art.replace('<svg ','<svg style="width:100%;height:auto;display:block" ')}</div>
  <div style="position:absolute;left:300px;top:34px;right:400px">
   <div style="display:inline-block;background:#c9a845;color:#0c0d14;font-weight:600;font-size:13px;border-radius:999px;padding:3px 12px;margin-bottom:10px">Marketing help for small UK businesses</div>
   <div style="font:800 38px/1.02 Archivo,sans-serif;letter-spacing:-.01em">Your marketing, <span style="color:#c9a845">herded</span> into shape.</div>
   <div style="font-size:15.5px;color:#d6dbf5;margin-top:9px">Plans · Training · Real people who do the work with you</div>
  </div></div>`;
 await render('linkedin-banner-1128x191.png',1128,191,banner,{scale:1});
 await render('linkedin-banner-2256x382.png',1128,191,banner,{scale:2});
 await b.close()})();
