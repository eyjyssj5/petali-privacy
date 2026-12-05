/* Render the actual packaged GLBs in the same WebGL renderer used on devices. */
const {chromium}=require('playwright');
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../gioco');
const models=path.join(root,'15-fiori-3d/gifts');
const mime={'.js':'text/javascript','.json':'application/json','.html':'text/html','.glb':'model/gltf-binary','.png':'image/png','.css':'text/css'};
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(pathname==='/qa.html'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><meta charset="utf-8"><body><script src="/gift-renderer.js"></script></body>')}
  const p=path.resolve(root,'.'+decodeURIComponent(pathname));
  if(!p.startsWith(root+path.sep))throw Error('bad path');
  const bytes=await fs.readFile(p);res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream'});res.end(bytes)
 }catch(e){res.writeHead(404);res.end('Not found')}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
  await page.goto('http://127.0.0.1:'+server.address().port+'/qa.html');
  const catalog=JSON.parse(await fs.readFile(path.join(models,'catalog.json'),'utf8'));
  const dest=path.join(models,'previews');await fs.mkdir(dest,{recursive:true});
  const metrics=[];
  for(const item of catalog){
   const out=await page.evaluate(async(id)=>{
    const r=await window.PetaliGiftRenderer.open(id,{size:840});
    try{
     const final=r.frame(1),tmp=document.createElement('canvas');tmp.width=final.width;tmp.height=final.height;
     const c=tmp.getContext('2d',{willReadFrequently:true});c.drawImage(final,0,0);
     const data=c.getImageData(0,0,tmp.width,tmp.height).data;
     let count=0,x0=tmp.width,x1=-1,y0=tmp.height,y1=-1;
     for(let i=0;i<data.length;i+=4)if(data[i+3]>16){let p=i/4,x=p%tmp.width,y=Math.floor(p/tmp.width);count++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
     const crop=document.createElement('canvas');crop.width=tmp.width;crop.height=tmp.height;const cc=crop.getContext('2d');const bw=x1-x0+1,bh=y1-y0+1,scale=Math.min((crop.width*.86)/bw,(crop.height*.86)/bh);cc.drawImage(tmp,x0,y0,bw,bh,(crop.width-bw*scale)/2,(crop.height-bh*scale)/2,bw*scale,bh*scale);const png=crop.toDataURL('image/png').split(',')[1];
     const finalRaw=final.toDataURL('image/png');const early=r.frame(.1).toDataURL('image/png');
     return {png,width:tmp.width,height:tmp.height,count,bounds:[x0,y0,x1,y1],animated:early!==finalRaw}
    }finally{r.close()}
   },item.id);
   assert.ok(out.width>=800&&out.height>=800,item.id+' resolution');
   assert.ok(out.count>out.width*out.height*.007,item.id+' blank/too small');
   assert.ok(out.bounds[0]>=2&&out.bounds[1]>=2&&out.bounds[2]<out.width-2&&out.bounds[3]<out.height-2,item.id+' clipped');
   const {png,...m}=out;await fs.writeFile(path.join(dest,item.id+'.png'),Buffer.from(png,'base64'));
   metrics.push({id:item.id,...m});console.log(item.id,JSON.stringify(m));
  }
  await fs.writeFile(path.join(dest,'render-report.json'),JSON.stringify(metrics,null,2));
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
