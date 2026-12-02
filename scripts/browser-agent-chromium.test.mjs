import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {createBrowserSession, probeBrowserMcp, skipNotice} from './lib/browserMcp.mjs'

// Real DOM geometry/event behavior. 真实 Chromium 由浏览器 MCP 提供（本地不再安装 Playwright 浏览器）；
// MCP 不可达时明确跳过并提示，而不是把环境缺失报成缺陷。
// Native port authorization, MotionEvent pacing and cancellation are exercised by Android tests.
if (!(await probeBrowserMcp())) {
  console.log(skipNotice('browser-agent-chromium'))
  process.exit(0)
}

const script=await readFile(new URL('../android/app/src/main/assets/browser-agent.js',import.meta.url),'utf8')
const servers=[]
async function serve(render){
  const server=createServer((request,response)=>{response.writeHead(200,{'content-type':'text/html; charset=utf-8'});response.end(render(request.url))})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));servers.push(server)
  return 'http://127.0.0.1:'+server.address().port
}
let mainUrl
const frameUrl=await serve(()=>`<!doctype html><style>body{margin:8px}button{min-height:44px}</style><button onclick="window.clicked=true">跨域框架按钮</button><iframe src="${mainUrl}/inner"></iframe>`)
mainUrl=await serve(path=>path==='/inner'?'<button onclick="window.clicked=true">嵌套框架按钮</button>':`<!doctype html><meta charset="utf-8">
<style>body{margin:16px;font:16px sans-serif}button,input,select{min-height:44px;margin:4px}#scroll{width:220px;height:80px;overflow:auto}#wide{width:800px;height:150px}#editor{min-height:44px;border:1px solid}#host,#closed{display:block}</style>
<button id="go" onclick="window.clicked=(window.clicked||0)+1">搜索</button><input id="query" aria-label="检索词">
<input id="secret" type="password" value="never-observe-this"><input id="otp" autocomplete="one-time-code" value="123456">
<input id="files" type="file" accept="image/*,.pdf" multiple><button disabled>不可用</button>
<div id="host"></div><div id="closed"></div><div id="editor" contenteditable role="textbox" aria-label="富文本"></div>
<select aria-label="顺序"><option value="a">第一项</option><option value="b">第二项</option></select>
<div id="scroll" aria-label="滚动区域"><div id="wide">容器内容</div></div>
<canvas id="canvas" width="160" height="60" style="border:1px solid"></canvas>
<iframe title="跨域" src="${frameUrl}"></iframe>
<script>
document.querySelector('#host').attachShadow({mode:'open'}).innerHTML='<span id="label">影子搜索</span><button aria-labelledby="label" onclick="window.shadowClicked=true">图标</button>';
const closed=document.querySelector('#closed').attachShadow({mode:'closed'});closed.innerHTML='<button onclick="window.closedClicked=true">封闭组件</button>';
document.querySelector('#canvas').addEventListener('pointerdown',event=>window.canvasTrusted=event.isTrusted);
document.querySelector('#query').addEventListener('input',event=>window.lastInput=document.querySelector('#query').value);
</script>`)

let session
try{
  session=await createBrowserSession({label:'browser-agent-chromium'})

  // 整套流程（含跨 frame 断言与可信点击）必须在一次 run() 里跑完：
  // MCP 单次调用不保留闭包，而这里要在同一文档上连续做注入、点击与取值。
  const out=await session.run(async(page,args)=>{
    const {mainUrl,frameUrl,script}=args
    await page.setViewportSize({width:1000,height:1000})
    await page.addInitScript({content:`window.__agentMessages=[];window.__newsNookAgentBridge={postMessage(value){window.__agentMessages.push(JSON.parse(value))}};`+script.replace('__ARGS__',JSON.stringify({action:'bootstrap'}))})
    const errors=[];page.on('pageerror',error=>errors.push(error.message))
    await page.goto(mainUrl)
    const r={steps:[],errors}
    const execute=(frame,payload)=>frame.evaluate(a=>window.__newsNookAgentExecute(a),payload)
    const observe=(frame)=>execute(frame,{action:'observe'})
    const target=(observation,label)=>{
      const found=observation.elements.find(item=>item.text===label)
      return found?{snapshot:observation.snapshot,id:found.id}:null
    }
    const need=(observation,label)=>{const t=target(observation,label);if(!t)throw new Error('Missing visible target: '+label);return t}

    let observation=await observe(page)
    r.shadowLocal=observation.elements.some(item=>item.text==='影子搜索')
    r.closedRoots=observation.elements.some(item=>item.text==='封闭组件')
    r.leaksPassword=JSON.stringify(observation).includes('never-observe-this')
    r.leaksOtp=JSON.stringify(observation).includes('123456')
    const file=observation.elements.find(item=>item.type==='file')
    r.fileMultiple=file?.multiple;r.fileAccept=file?.accept

    for(const label of ['影子搜索','封闭组件']){
      observation=await observe(page)
      const prepared=await execute(page,{action:'prepare_click',...need(observation,label)})
      r.steps.push({step:'prepare_click:'+label,ok:prepared.ok,error:prepared.error??null})
      await page.mouse.click(prepared.x,prepared.y)
    }
    r.shadowAndClosedClicked=await page.evaluate(()=>Boolean(window.shadowClicked&&window.closedClicked))

    observation=await observe(page)
    const typed=await execute(page,{action:'type',...need(observation,'检索词'),text:'  保留空格  '})
    r.typeOk=typed.ok
    r.queryValue=await page.locator('#query').inputValue()
    r.lastInput=await page.evaluate(()=>window.lastInput)
    observation=await observe(page)
    r.observedValue=observation.elements.find(item=>item.text==='检索词')?.value
    await execute(page,{action:'type',...need(observation,'检索词'),text:''})
    r.clearedValue=await page.locator('#query').inputValue()
    await page.locator('#query').evaluate(input=>input.addEventListener('beforeinput',event=>event.preventDefault(),{once:true}))
    observation=await observe(page)
    const rejected=await execute(page,{action:'type',...need(observation,'检索词'),text:'被网页拒绝'})
    r.rejectedDispatched=rejected.dispatched
    r.rejectedValue=await page.locator('#query').inputValue()

    observation=await observe(page)
    const previous=need(observation,'搜索')
    await page.locator('#go').evaluate(button=>button.textContent='确认付款')
    r.targetChanged=(await execute(page,{action:'click',...previous})).code
    r.clicksBeforeCover=await page.evaluate(()=>window.clicked||0)

    observation=await observe(page)
    const covered=need(observation,'确认付款')
    await page.locator('#go').evaluate(button=>{
      const rect=button.getBoundingClientRect(),cover=document.createElement('div')
      cover.id='cover';cover.style=`position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;z-index:9999;background:white`;document.body.append(cover)
    })
    r.obscured=(await execute(page,{action:'click',...covered})).code
    await page.locator('#cover').evaluate(element=>element.remove())
    observation=await observe(page)
    r.disabled=(await execute(page,{action:'click',...need(observation,'不可用')})).code

    observation=await observe(page)
    await execute(page,{action:'choose',...need(observation,'顺序'),text:'b'})
    r.selectValue=await page.locator('select').inputValue()
    observation=await observe(page)
    await execute(page,{action:'scroll',...need(observation,'滚动区域'),direction:'right'})
    r.scrollLeft=await page.locator('#scroll').evaluate(element=>element.scrollLeft)
    observation=await observe(page)
    await page.locator('#query').evaluate(input=>input.setAttribute('placeholder','变更'))
    r.staleScreen=(await execute(page,{action:'validate_snapshot',snapshot:observation.snapshot})).code

    const child=page.frames().find(frame=>frame.url().startsWith(frameUrl))
    const nested=page.frames().find(frame=>frame.url()===mainUrl+'/inner')
    r.hasChild=Boolean(child);r.hasNested=Boolean(nested)
    const ids=new Set([observation.frameId])
    const frameResults=[]
    for(const [frame,label] of [[child,'跨域框架按钮'],[nested,'嵌套框架按钮']]){
      if(!frame){frameResults.push({label,missing:true});continue}
      const inner=await execute(frame,{action:'observe'})
      ids.add(inner.frameId)
      const clicked=await execute(frame,{action:'click',...need(inner,label)})
      frameResults.push({label,ok:clicked.ok,clicked:await frame.evaluate(()=>window.clicked)})
    }
    r.frameResults=frameResults
    r.frameIdCount=ids.size

    if(child){
      await child.evaluate(()=>window.__newsNookAgentBridge.onmessage({data:JSON.stringify({type:'cancel',runId:'old-run',requestId:'barrier'})}))
      await child.evaluate(()=>window.__newsNookAgentBridge.onmessage({data:JSON.stringify({type:'command',runId:'old-run',requestId:'stale',args:{action:'observe'}})}))
      const reply=await child.evaluate(()=>window.__agentMessages.at(-1))
      r.staleReplyDispatched=reply?.result?.dispatched
      r.staleReplyError=reply?.result?.error??null
    }

    const canvas=await page.locator('#canvas').boundingBox()
    await page.mouse.click(canvas.x+20,canvas.y+20)
    r.canvasTrusted=await page.evaluate(()=>window.canvasTrusted)
    return r
  },{mainUrl,frameUrl,script})

  assert.equal(out.shadowLocal,true,'shadow-local aria-labelledby resolves')
  assert.equal(out.closedRoots,true,'document-start hook captures closed roots')
  assert.equal(out.leaksPassword,false)
  assert.equal(out.leaksOtp,false)
  assert.equal(out.fileMultiple,true)
  assert.equal(out.fileAccept,'image/*,.pdf')

  for(const step of out.steps){
    assert.equal(step.ok,true,`${step.step}: ${step.error}`)
  }
  assert.equal(out.shadowAndClosedClicked,true)
  assert.equal(out.typeOk,true)
  assert.equal(out.queryValue,'  保留空格  ')
  assert.equal(out.lastInput,'  保留空格  ')
  assert.equal(out.observedValue,'  保留空格  ')
  assert.equal(out.clearedValue,'')
  assert.equal(out.rejectedDispatched,false)
  assert.equal(out.rejectedValue,'')
  assert.equal(out.targetChanged,'TARGET_CHANGED')
  assert.equal(out.clicksBeforeCover,0)
  assert.equal(out.obscured,'OBSCURED')
  assert.equal(out.disabled,'DISABLED')
  assert.equal(out.selectValue,'b')
  assert.ok(out.scrollLeft>0)
  assert.equal(out.staleScreen,'STALE_SCREENSHOT')

  assert.equal(out.hasChild,true,'cross-origin nested frames load')
  assert.equal(out.hasNested,true,'cross-origin nested frames load')
  for(const result of out.frameResults){
    assert.equal(result.missing,undefined,`frame for ${result.label} must exist`)
    assert.equal(result.ok,true,`${result.label} click must succeed`)
    assert.equal(result.clicked,true,`${result.label} click must land`)
  }
  assert.equal(out.frameIdCount,3,'each real frame has its own document identity')
  assert.equal(out.staleReplyDispatched,false)
  assert.match(out.staleReplyError??'',/停止|暂停/)
  assert.equal(out.canvasTrusted,true)
  assert.deepEqual(out.errors,[])
  console.log('Chromium: real shadow/frame geometry, trusted clicks, input events, values, stale/covered targets and cancellation PASS')
}finally{
  await session?.close()
  for(const server of servers)await new Promise(resolve=>server.close(resolve))
}
