const {chromium}=require("playwright-core");
const {readFileSync}=require("node:fs");
const {createHash}=require("node:crypto");
const {pathToFileURL}=require('node:url');
const assert=require("node:assert/strict");
process.chdir(require("node:path").join(__dirname,".."));
const local=pathToFileURL("public/index.html").href;
const html=readFileSync("public/index.html","utf8");
const key="to-do-lis:tasks:v2";
const headers=Object.fromEntries(require("../vercel.json").headers[0].headers.map(h=>[h.key,h.value]));
const policy=headers["Content-Security-Policy"];
assert(policy.includes("frame-ancestors 'none'") && headers['X-Frame-Options']==="DENY");
assert.equal(policy.split("; frame-ancestors")[0],html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]);
assert(!policy.includes("unsafe-"));
assert(!/\{\{[a-z]+\}\}/.test(html));
const blocks=[...html.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g)];
assert.equal(blocks.length,3);
for(const [,type,src] of blocks) {
  const hash=createHash("sha256").update(src).digest("base64");
  assert(policy.split('; ').find(s=>s.startsWith(type+'-src ')).includes("'sha256-"+hash+"'"));
}
const runtime=blocks.filter(b=>b[1]==='script').map(b=>b[2]).join("\n");
assert(!/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|eval|innerHTML|outerHTML|insertAdjacentHTML|cookie|postMessage|importScripts|apiKey|api_key|password|secret|credentials|bearer|access_token|private_key)\b/i.test(runtime));
assert(!/-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:api[_-]?key|password|access[_-]?token|client[_-]?secret)\s*[:=]/i.test(html));
assert(!/\s(?:src|href|action)="(?!data:|#)/i.test(html));
console.log("Hashes, asset origins, network APIs and secret indicators checked.");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try {
  for(const url of [local,"https://todo.test/"]) {
   const ctx=await browser.newContext({locale:'ru-RU'});
   const external=[],errors=[];
   await ctx.route(/^https?:/,route=>{
     if (route.request().url()==="https://todo.test/") return route.fulfill({status:200,contentType:"text/html; charset=utf-8",body:html,headers});
     external.push(route.request().url());
     return route.abort();
   });
   const p=await ctx.newPage();
   p.setDefaultTimeout(4500);
   p.on("pageerror",e=>errors.push(e.message));
   p.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,200))});
   await p.goto(url);
   const get=()=>p.evaluate(k=>localStorage.getItem(k),key);
   const put=value=>p.evaluate(([k,v])=>localStorage.setItem(k,v),[key,value]);
   const label="Проверить <b>договор</b> & счёт";
   await p.fill("#task",label);
   await p.click(".add");
   await p.reload();
   assert.equal(await p.locator(".title").textContent(),label);
   assert.equal(await p.locator(".title *").count(),0);
   await p.click(".edit");
   await p.fill("textarea",label+" 2");
   await p.click(".save");
   await p.click("li label");
   await p.click("#theme");
   await p.waitForSelector(".theme-layer",{state:"detached"});
   await p.reload();
   assert.equal(await p.locator("#percent").textContent(),"100%");
   assert.equal(await p.locator("#theme").getAttribute("aria-checked"),"true");
   assert(await p.evaluate(()=>[...document.images].every(i=>i.naturalWidth>0)));
   const good=await get();
   if(url!==local) {
    const next=await ctx.newPage();
    await next.goto(url);
    await next.fill("#task","Вторая вкладка");
    await next.click(".add");
    await p.waitForSelector("#data-error");
    assert.equal(JSON.parse(await get()).length,2);
    await next.close();
   }
   for(const bad of ["[", "null", JSON.stringify([{text:"  ",priority:true,done:false}]),JSON.stringify([{text:"а".repeat(501),priority:true,done:false}]),JSON.stringify([{text:"Дело",done:0,priority:false}])]) {
    await put(bad);
    await p.reload();
    assert(await p.isVisible("#data-error"));
    assert(!(await p.isVisible("#create")));
    assert.equal(await get(),bad);
   }
   await put(good);
   await p.reload();
   assert.equal(await p.locator(".title").textContent(),label+" 2");
   assert.deepEqual(external,[]);
   assert.deepEqual(errors,[]);
   console.log(url===local?"File mode":"Simulated Vercel headers","passed. No external HTTP requests, CSP errors or lost records.");
   await ctx.close();
  }
 } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1});
