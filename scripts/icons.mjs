// Rasterize our three brand paths at native sizes. Run after changing logo.tsx.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {PNG} from 'pngjs'
import {chromium} from 'playwright-core'
const paths=Array.from(readFileSync('apps/web/src/logo.tsx','utf8').matchAll(/<path d="([^"]+)" fill="([^"]+)"/g),r=>r.slice(1))
if(paths.length!==3)throw Error('Review the brand paths before generating icons')
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome'})
try{
const page=await browser.newPage()
const files=readdirSync('application',{recursive:true}).filter(x=>/^(android\/app\/src\/main\/res|ios\/App\/App\/Assets.xcassets)\/.+\.png$/.test(x))
for(const file of files){
 const {width,height}=PNG.sync.read(readFileSync('application/'+file))
 const raw=await page.evaluate(({paths,file,width,height})=>{
 const canvas=document.createElement('canvas')
 canvas.width=width;canvas.height=height
 const ctx=canvas.getContext('2d')
 const splash=/splash/i.test(file), foreground=file.includes('foreground')
 const size=Math.round(Math.min(width,height)*(splash?.22:foreground?.75:1))
 if(!foreground){
 ctx.fillStyle=splash?'#f5f6fb':'#5145cc'
 ctx.fillRect(0,0,width,height)
 }
 ctx.translate((width-size)/2,(height-size)/2)
 ctx.scale(size/40,size/40)
 if(splash){
 ctx.fillStyle='#5145cc';ctx.beginPath();ctx.roundRect(0,0,40,40,13);ctx.fill()
 }
 for(const [d,fill] of paths){ctx.fillStyle=fill;ctx.fill(new Path2D(d))}
 return canvas.toDataURL().split(',')[1]
 },{paths,file,width,height})
 const png=PNG.sync.read(Buffer.from(raw,'base64'))
 writeFileSync('application/'+file,PNG.sync.write(png,{colorType:file.includes("foreground")?6:2}))
}
console.log('Rendered',files.length,'launch icons and screens')
}finally{await browser.close()}
