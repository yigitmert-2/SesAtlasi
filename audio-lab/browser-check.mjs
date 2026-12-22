// Optional local integration rig, isolated from the application. No OS audio devices are opened.
import express from 'express'
import { readFile } from 'node:fs/promises'
import { transformWithEsbuild } from 'vite'
const app = express()
const library = JSON.parse(await readFile('audio-lab/library.json', 'utf8'))
const queries = JSON.parse(await readFile('audio-lab/sources.json', 'utf8'))
for (const name of ['capture', 'decode', 'fingerprint']) {
  const { code } = await transformWithEsbuild(await readFile(name + '.ts', 'utf8'), name + '.ts')
  app.get('/' + name, (_, res) => res.type('js').send(code))
}
app.get('/library', (_, res) =>
  res.json(library.map((x, i) => ({ frames: x.frames, work: i + 1, title: x.title }))),
)
app.get('/audio/:name', async (req, res) => {
  if (!/^(sample-[1-4]|outside)$/.test(req.params.name)) return res.sendStatus(404)
  const clip = await readFile('audio-lab/examples/' + req.params.name + '.wav')
  res.type('audio/wav').send(clip)
})
app.get('/', (_, res) =>
  res.type('html').send(`<!doctype html>
<html lang="tr"><meta charset="utf-8"><title>SesAtlası tarayıcı testi</title>
<style>body{font:18px system-ui;max-width:900px;margin:5vw auto;padding:20px;background:#111016;color:#eee}button{background:#ceb4ff;border:0;border-radius:16px;padding:15px 30px;font-weight:bold}pre{white-space:pre-wrap}a{color:#cab0ff}</style>
<h1>SesAtlası tarayıcı testi</h1>
<p>Bu test gerçek mikrofon ya da hoparlör açmaz. Kaynak, tarayıcının ürettiği sanal ses akışıdır.</p>
<button>WAV ve MediaRecorder testini başlat</button><pre aria-live="polite"></pre>
<small>Kevin MacLeod · incompetech.com · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Kısaltılmış mono örnekler</small>
<ul>${[...queries.slice(0, 4), queries[60]].map((x) => '<li><a href="' + x.url + '">' + x.title + '</a></li>').join('')}</ul>
<script type="module">
import {decode} from './decode'
import {recordSample,monitorInput} from './capture'
import {match} from './fingerprint'
const button=document.querySelector('button')
const out=document.querySelector('pre')
const print=s=>out.textContent+=s+'\\n'
button.onclick=async()=>{
 button.disabled=true
 out.textContent=''
 const ctx=new AudioContext()
 try{
  await ctx.resume()
  const library=await (await fetch('/library')).json()
  let passed=0
  let wav
  for(const [i,name] of ['sample-1','sample-2','sample-3','sample-4','outside'].entries()){
   const blob=await(await fetch('/audio/'+name)).blob()
   if(i===0)wav=blob
   const id=match(await decode(blob,true),library)
   const ok=id===(i===4?null:i+1)
   passed+=Number(ok)
   print((ok?'Geçti':'Hata')+' · '+name+' · '+(library[id-1]?.title||'Eşleşme yok'))
  }
  const dest=ctx.createMediaStreamDestination()
  const source=ctx.createBufferSource()
  source.buffer=await ctx.decodeAudioData(await wav.arrayBuffer())
  source.connect(dest)
  print('Sanal mikrofon akışı kaydediliyor…')
  let peak=0, last=6, quiet=false
  const blob=await recordSample(new AbortController().signal,stream=>{
    source.start(ctx.currentTime+1.8,1.21)
    return monitorInput(stream,m=>{
      if(m.quiet) quiet=true
      peak=Math.max(peak,m.level??0)
      last=m.seconds
    })
  },{getUserMedia:async()=>dest.stream})
  source.stop()
  const id=match(await decode(blob,true),library)
  const success=id===1&&dest.stream.getTracks().every(t=>t.readyState==='ended')
  print((success?'Geçti':'Hata')+' · '+blob.type+' · '+(library[id-1]?.title||'Eşleşme yok'))
  const ok=quiet&&peak>15&&last<=1
  print((ok?'Geçti':'Hata')+' · düşük ses uyarısı '+quiet+' · en yüksek seviye '+peak+' · kalan saniye '+last)
  print('Sonuç '+(passed+Number(success)+Number(ok))+'/7')
 }catch(e){print(e.name+' '+e.message)}
 finally{await ctx.close();button.disabled=false}
}
</script></html>`),
)
const server = app.listen(53203, '127.0.0.1', () => console.log('http://127.0.0.1:53203'))
setTimeout(() => server.close(), 300000).unref()
