const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
process.chdir(require("node:path").join(__dirname,".."));
(async()=>{
 require("node:fs").mkdirSync("test-results",{recursive:true});
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try {
 const p=await browser.newPage({viewport:{width:1440,height:900},locale:"ru-RU"});
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 p.on("console",m=>{if(m.type()==="error") errors.push(m.text())});
 await p.goto(pathToFileURL("public/index.html").href);
 await p.evaluate(()=>document.fonts.ready);
 const q=s=>p.locator(s);
 const view=async(w,h,name)=>{
  await p.setViewportSize({width:w,height:h});
  await p.mouse.move(0,0);
  await p.waitForTimeout(160);
  await p.screenshot({path:"test-results/"+name+".png"});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 };
 await view(1440,900,"large");
 assert.equal(await q("li").count(),0);
 assert(await q(".empty").isVisible());
 assert.equal(await q("#percent").textContent(),"0%");
 async function sweep(name, dark, fallback = false) {
  await q("#theme").click();
  await p.waitForFunction(()=>document.getAnimations().some(a=>a.animationName==="sweep"));
  await p.evaluate(()=>{
    for(const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime=575;
    }
  });
  const shot=await p.screenshot({path:"test-results/"+name+".png"});
  const {data,info}=await require("sharp")(shot).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const left=data[(info.width*95+25)*3], right=data[(info.width*96-25)*3];
  console.log(name,left,right);
  assert(dark ? left<40 && right>230 : left>230 && right<40);
  await p.evaluate(()=>document.getAnimations().forEach(a=>a.finish()));
  if(fallback) await p.waitForTimeout(920);
  await p.waitForFunction(()=>document.getAnimations().length===0);
  assert.equal(await q("#theme").getAttribute("aria-checked"),String(dark));
 }
 await sweep("to-night",true);
 await view(1440,900,"dark");
 await sweep("to-day",false);
 await q("#task").fill("Текст до переключения");
 await q("#theme").click();
 await p.waitForTimeout(400);
 await q("#theme").click();
 await p.waitForSelector(".theme-layer",{state:"detached",timeout:3000});
 assert.equal(await q("#theme").getAttribute("aria-checked"),"false");
 assert.equal(await q("#task").inputValue(),"Текст до переключения");
 await q("#task").fill("");
 await p.reload();
 assert.equal(await q("#theme").getAttribute("aria-checked"),"false");
 await view(1280,720,"compact");
 await view(390,844,"mobile");
 await sweep("mobile-night",true);
 await view(320,640,"small");
 await p.setViewportSize({width:1366,height:768});
 await p.evaluate(()=>{document.startViewTransition=undefined});
 await sweep("fallback",false,true);
 await p.emulateMedia({reducedMotion:"reduce"});
 await q("#theme").click();
 await p.waitForFunction(()=>document.getAnimations().some(a=>a.animationName==="dissolve"));
 await p.waitForSelector(".theme-layer",{state:"detached"});
 assert.equal(await q("#theme").getAttribute("aria-checked"),"true");
 await p.evaluate(()=>localStorage.setItem("to-do-lis:tasks:v1", JSON.stringify([
  {text:"Моя задача",priority:true,done:false},
  {text:"Подготовить презентацию к встрече",priority:true,done:false},
  {text:"Записаться к стоматологу",priority:false,done:true},
  {text:"Купить продукты на ужин",priority:false,done:false},
  {text:"Сделать утреннюю зарядку",priority:false,done:true},
  {text:"Разобрать почту",priority:false,done:true}
 ])));
 await p.reload();
 assert.deepEqual(await q(".title").allTextContents(),["Моя задача"]);
 await q("#task").fill("     ");
 await q(".add").click();
 assert(await q("#invalid").isVisible());
 const title="Купить <хлеб> & фрукты";
 await q("#task").fill(title);
 await q("#create .star").click();
 await q(".add").click();
 assert.equal(await q(".title").first().textContent(),title);
 assert.equal(await q("#percent").textContent(),"0%");
 await q("li label").first().click();
 assert.equal(await q("#percent").textContent(),"50%");
 await q(".edit").first().click();
 await q("textarea").fill("   ");
 await q(".save").click();
 assert(await q(".editor .error").isVisible());
 await q("textarea").fill("После правки");
 await q("textarea").press("Enter");
 await p.reload();
 assert.equal(await q(".title").first().textContent(),"После правки");
 assert.equal(await q("#theme").getAttribute("aria-checked"),"true");
 assert.equal(await q("li .star").first().getAttribute("aria-pressed"),"true");
 assert(await q("li input").first().isChecked());
 await q("li .star").first().click();
 assert.equal(await q(".title").nth(1).textContent(),"После правки");
 await q(".edit").nth(1).click();
 await q("textarea").fill("Отмена");
 await q("textarea").press("Escape");
 assert.equal(await q(".title").nth(1).textContent(),"После правки");
 await q("li label").nth(1).click();
 await q("#theme").click();
 while(await q("li").count()) await q(".delete").first().click();
 await p.reload();
 assert.equal(await q("li").count(),0);
 assert.equal(await q("#percent").textContent(),"0%");
 await view(1280,800,"empty");
 await p.setViewportSize({width:320,height:660});
 await q("#task").fill("А".repeat(500));
 await q("#task").press("Enter");
 await view(320,660,"wrap");
 await q("li input").press("Space");
 assert.equal(await q("#percent").textContent(),"100%");
 await p.reload();
 assert.equal(await q("#percent").textContent(),"100%");
 assert.deepEqual(errors,[]);
 console.log("All checks passed.");
 } finally {await browser.close()}
})().catch(e=>{console.error(e); process.exitCode=1})
