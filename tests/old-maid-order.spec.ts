import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { OldMaid } from "../server/oldmaid.ts";
import { cardName, type Down, type Reply, type Request, type Snapshot, type Up } from "../shared/games.ts";

test.use({launchOptions:{executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-webgl","--disable-gpu"]}});

async function setup() {
  const prior = start.oldmaid;
  start.oldmaid = (names) => {
    const game = new OldMaid(names);
    game.hands = [[0,14],[28,3,52],[18,6,33]];
    game.turn = 0;
    game.target = 1;
    game.phase = "draw";
    return game;
  };
  const inviteCode = randomBytes(32).toString("base64url");
  const {app,server,stop} = createApp({dbPath:":memory:",signupInviteCode:inviteCode});
  app.use(express.static("dist"));
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const address=server.address();
  if(!address || typeof address==="string") throw new Error("Local browser fixture did not bind");
  return {
    origin:"http://127.0.0.1:"+address.port,inviteCode,
    close:async()=>{start.oldmaid=prior; server.closeAllConnections(); await stop();},
  };
}
async function wire(origin:string,cookie?:string) {
  const socket:Socket<Down,Up> = io(origin,{transports:["websocket"],reconnection:false,forceNew:true,
    extraHeaders:{Origin:origin,...cookie ? {Cookie:cookie} : {}},
  });
  let latest: Snapshot | undefined;
  socket.on("state",value=>{latest=value;});
  await new Promise<void>((resolve,reject)=>{socket.once("connect",resolve);socket.once("connect_error",reject);});
  return {
    send:(m:Request):Promise<Reply>=>socket.timeout(7500).emitWithAck("request",m),
    state:()=>latest,
    close:()=>socket.close(),
  };
}
async function account(fixture:Awaited<ReturnType<typeof setup>>) {
  const reply=await fetch(fixture.origin+"/api/register",{
    method:"POST",headers:{"Content-Type":"application/json",Origin:fixture.origin},
    body:JSON.stringify({username:"maid_order_fixture",password:"test-only secure phrase",inviteCode:fixture.inviteCode}),
  });
  expect(reply.status, reply.ok ? undefined : await reply.text()).toBe(201);
  const cookie = reply.headers.getSetCookie().map(c=>c.split(";",1)[0]).join("; ");
  expect((await fetch(fixture.origin + "/api/account/nickname", {method:"POST", headers:{Origin:fixture.origin,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({displayName:"솔"})})).status).toBe(200);
  return cookie;
}
async function seed(fixture:Awaited<ReturnType<typeof setup>>) {
  const cookie=await account(fixture);
  const a=await wire(fixture.origin,cookie);
  const created=await a.send({kind:"create",game:"oldmaid",name:"솔"});
  expect(created.error).toBeUndefined();
  const code=created.code!;
  const b=await wire(fixture.origin);
  const c=await wire(fixture.origin);
  const joinedB=await b.send({kind:"join",code,name:"달"});
  const joinedC=await c.send({kind:"join",code,name:"별"});
  for (const r of [created,joinedB,joinedC]) { expect(r.error).toBeUndefined(); expect(r.token).toBeTruthy(); }
  return {code, cookie, clients:[a,b,c], seats:[created,joinedB,joinedC]};
}
const rack=(page:Page)=>page.locator(".maidOwnSlot");
const center=(page:Page)=>page.locator(".maidStage");
const tokenSeat=(page:Page,origin:string,code:string,token:string)=>page.addInitScript(({origin,code,token})=>{
  if(location.origin===origin && !sessionStorage.getItem("hanpan.seat"))
    sessionStorage.setItem("hanpan.seat",JSON.stringify({code,token}));
},{origin,code,token});
const ownCard=(page:Page,slot:number,face:number)=>
  page.getByRole("button",{name:slot+"번째 내 카드 · "+cardName(face),exact:true});
const pick=(page:Page,n:number)=>page.getByRole("button",{name:n+"번째 뒷면 뽑기",exact:true});
const fit=async (page:Page) => {
  await expect(center(page)).toBeInViewport({ratio:.97});
  await expect(rack(page).first()).toBeInViewport({ratio:.96});
  await expect(rack(page).last()).toBeInViewport({ratio:.96});
  const face=await rack(page).first().locator(".card").evaluate((node)=>{
    const box=node.getBoundingClientRect();
    const trace=[];
    for (let el:Element | null=node;el && trace.length<6;el=el.parentElement) {
      const css=getComputedStyle(el);
      trace.push({class:el.className,width:css.width,min:css.minWidth,faceVar:css.getPropertyValue("--maid-own-face")});
    }
    return {width:box.width,height:box.height,trace};
  });
  expect(face.width,JSON.stringify(face.trace)).toBeGreaterThanOrEqual(42);
  expect(face.height).toBeGreaterThanOrEqual(55);
  const size=page.viewportSize()!;
  const extent=await page.evaluate(()=>{
    const immersive=document.querySelector<HTMLElement>(".roomStage.immersive");
    return {width:document.documentElement.scrollWidth, height:document.documentElement.scrollHeight,
      clipped:immersive ? immersive.scrollHeight-immersive.clientHeight : undefined};
  });
  expect(extent.width).toBeLessThanOrEqual(size.width);
  // On short normal desktop there can be footer/document scroll. Both actual
  // fan and rack must fit above the fold; fullscreen must not clip the stage.
  if (extent.clipped !== undefined) expect(extent.clipped).toBeLessThanOrEqual(2);
  console.log("Old Maid actual viewport",size,extent);
};

test("Old Maid live wires preserve a private slot order, accept an unrelated revision and reject stale offers",async()=>{
  const app=await setup();
  const sockets: Awaited<ReturnType<typeof wire>>[]=[];
  try {
    const {code,clients:[a,b,c],seats}=await seed(app);
    sockets.push(a,b,c);
    await expect.poll(()=>a.state()?.players.length).toBe(3);
    expect((await a.send({kind:"start",rev:a.state()!.rev})).error).toBeUndefined();
    await expect.poll(()=>c.state()?.table?.maid?.count).toBe(3);
    const draw=a.state()!.table!.moves[0];
    const earlierRev=a.state()!.rev;
    const key=c.state()!.table!.maid!.arrangeKey!;
    expect((await b.send({kind:"move",rev:b.state()!.rev,key:key+":2,0,1"})).error).toBeTruthy();
    expect((await c.send({kind:"move",rev:c.state()!.rev,key:key+":2,0,1"})).error).toBeUndefined();
    await expect.poll(()=>c.state()?.table?.hand).toEqual([33,18,6]);
    expect(a.state()!.table!.hand).toEqual([0,14]);
    expect(a.state()!.table!.stats.every(s=>s.cards===undefined)).toBe(true);
    expect(b.state()!.table!.maid!.arrangeKey).toBeUndefined();
    c.close();
    const again=await wire(app.origin);
    sockets.push(again);
    expect((await again.send({kind:"resume",code,token:seats[2].token})).error).toBeUndefined();
    await expect.poll(()=>again.state()?.table?.hand).toEqual([33,18,6]);
    expect((await a.send({kind:"move",rev:earlierRev,key:draw.key})).error).toBeUndefined();
    await expect.poll(()=>b.state()?.table?.maid?.target).toBe(2);
    expect(b.state()!.table!.maid!.count).toBe(3);
    expect(again.state()!.table!.maid!.arrangeKey).toBeUndefined();
    expect((await again.send({kind:"move",rev:again.state()!.rev,key:key+":1,0,2"})).error).toBeTruthy();
    expect((await b.send({kind:"move",rev:b.state()!.rev,key:draw.key})).error).toBeTruthy();
    expect((await b.send({kind:"move",rev:b.state()!.rev,key:b.state()!.table!.moves[0].key})).error).toBeUndefined();
    await expect.poll(()=>b.state()?.table?.receipt).toContain(cardName(33));
    expect(again.state()!.table!.receipt).toBeUndefined();
    expect(a.state()!.table!.receipt).not.toContain(cardName(33));
  } finally {
    sockets.forEach(s=>s.close());
    await app.close();
  }
});

test("Old Maid live PCs: identity, real drag, keyboard order, resumed ownership, and anonymous exact ordinal draw",async({browser},info)=>{
  test.setTimeout(140000);
  const app=await setup();
  const pages: Page[]=[];
  const sockets: Awaited<ReturnType<typeof wire>>[]=[];
  try {
    const {code,cookie,clients:[a,b,c],seats}=await seed(app);
    sockets.push(a,b,c);
    await expect.poll(()=>a.state()?.players.length).toBe(3);
    expect((await a.send({kind:"start",rev:a.state()!.rev})).error).toBeUndefined();
    const host=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
    const next=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:"reduce"});
    const third=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:"reduce"});
    pages.push(host,next,third);
    await host.context().addCookies(cookie.split("; ").map((row)=>{
      const at=row.indexOf("=");
      return {name:row.slice(0,at),value:row.slice(at+1),url:app.origin,httpOnly:true};
    }));
    for(const [i,page] of pages.entries()){
      await tokenSeat(page,app.origin,code,seats[i].token!);
      await page.goto(app.origin+"/?room="+code,{waitUntil:"domcontentloaded"});
      await expect(center(page)).toBeVisible({timeout:24000});
    }
    await fit(host); await fit(next);
    await expect(center(host)).toContainText("달님의 패");
    await expect(center(host).locator(".maidCrest")).toHaveAttribute("data-avatar-kind","person");
    await expect(next.locator("[data-maid-arrange-locked]")).toContainText("솔님이");
    await expect(next.locator(".maidOwnSlot:enabled")).toHaveCount(0);
    // First mover uses a native keyboard arrow; focus follows the same face.
    await ownCard(host,2,14).press("ArrowLeft");
    await expect(ownCard(host,1,14)).toBeFocused();
    await expect(host.locator(".maidAnnounce")).toContainText("1번째");
    await pick(host,1).focus();
    await third.bringToFront();
    await ownCard(third,3,33).dragTo(ownCard(third,1,18));
    await expect(ownCard(third,1,33)).toBeEnabled();
    await expect(ownCard(third,2,18)).toBeEnabled();
    await third.reload({waitUntil:"domcontentloaded"});
    await expect(ownCard(third,1,33)).toBeEnabled({timeout:24000});
    await expect(ownCard(third,3,6)).toBeEnabled();
    await host.bringToFront();
    await expect(pick(host,1)).toBeFocused();
    await pick(host,1).press("Enter");
    await expect(host.locator(".privateReceipt")).toContainText(cardName(28));
    await expect(center(next)).toContainText("별님의 패");
    await expect(third.locator("[data-maid-arrange-locked]")).toContainText("달님이");
    const backs=center(next).locator(".maidFan");
    await expect(backs.locator(".card.back")).toHaveCount(3);
    await expect(backs.locator("[data-rank], [data-card-id], img")).toHaveCount(0);
    await expect.poll(()=>backs.locator("[data-draw-position]").evaluateAll(nodes=>
      nodes.map(n=>n.getAttribute("data-draw-position")))).toEqual(["1","2","3"]);
    await next.bringToFront();
    if (process.env.MAID_PROOF==="1") await next.screenshot({path:info.outputPath("old-maid-target.jpg"),timeout:12000,type:"jpeg"});
    await pick(next,1).press("Enter");
    await expect(next.locator(".privateReceipt")).toContainText(cardName(33));
    await expect(third.locator(".privateReceipt")).toHaveCount(0);
    await expect(host.locator(".privateReceipt")).not.toContainText(cardName(33));
    for(const page of [host,next]){
      await page.bringToFront();
      await page.getByRole("button",{name:"전체 화면",exact:true}).press("Enter");
      await expect(page.locator(".roomStage.immersive")).toHaveCount(1);
      await fit(page);
      await expect(center(page).locator(".maidFan [data-rank]")).toHaveCount(0);
      if(await page.evaluate(()=>!!document.fullscreenElement)) {
        await page.evaluate(()=>document.exitFullscreen());
      } else {
        await page.keyboard.press("Escape");
      }
      await expect(page.locator(".roomStage.immersive")).toHaveCount(0);
    }
  } finally {
    await Promise.all(pages.map(p=>p.close()));
    sockets.forEach(s=>s.close());
    await app.close();
  }
});
