import assert from "node:assert/strict";
import test from "node:test";
import { NightMarket } from "../server/night-market.ts";
import { lastWorldArrival, nightTurnPrompt, paymentDirection, paymentReason, purchaseRentPreview, worldLedger } from "../web/night-play-flow.ts";
import type { NightHistory } from "../shared/night-market.ts";
const names = ["민트", "망고"];
const snap = (game: NightMarket, seat = 0) => game.view(seat).nightMarket!;
test("First-turn and observer guidance follows real purchase/build authority without leaking bid amounts", () => {
  const g = new NightMarket(names, {die: () => 1});
  const before = snap(g);
  assert.match(nightTurnPrompt(before,0,true,1,false).hint!,/두 눈의 합/);
  const roll = g.view(0).moves[0];
  assert(g.act(0,roll.key));
  const after = snap(g);
  assert.equal(lastWorldArrival(after)?.tile.name,"서울");
  assert.equal(nightTurnPrompt(after,0,false,0,false).title,"서울 토지 매입 결정 중");
  for (const [phase, expected] of [["transfer","환승권"],["cruise","일주선"],["build","건설"],["liquidate","지급할 돈"]] as const)
    assert.match(nightTurnPrompt({...after,phase},0,false,0,false).title,new RegExp(expected));
  const auction = {...after,phase:"auction" as const,auction:{city:2,visitor:0,expiresAt:0,replied:[false,true],ownBid:1200000}};
  assert(!JSON.stringify(nightTurnPrompt(auction,0,true,1,false)).includes("1200000"));
  assert.equal(lastWorldArrival({...after,phase:"transfer"}),undefined);
});

test("Latest arrival keeps only matching subsequent payments, and my cash view excludes other-wallet bonuses", () => {
  const g = new NightMarket(names,{die:()=>1});
  assert(g.act(0,g.view(0).moves[0].key));
  const view = snap(g);
  const id = view.movement!.id;
  const rows: NightHistory[] = [
    {id:id-1,kind:"airport",amount:1200000,to:0,city:0,text:"old airport"},
    ...view.history,
    {id:id+1,kind:"airport",amount:1200000,to:1,city:0,text:"guest airport"},
    {id:id+2,kind:"rent",amount:440000,from:1,to:0,city:2,text:"rent"},
  ];
  assert.deepEqual(lastWorldArrival({...view,history:rows})?.payments.map(r=>r.id),[id+1,id+2]);
  assert.deepEqual(worldLedger(rows,0,false).map(r=>r.id),[id-1,id+2]);
  assert.equal(worldLedger(rows,0,true).length,3);
  assert.equal(paymentReason(rows.at(-1)!),"서울 통행료");
  assert.deepEqual(paymentDirection(rows.at(-1)!,0,names),{from:"망고",to:"나",sign:"+"});
  assert.deepEqual(paymentDirection(rows.at(-1)!,1,names),{from:"나",to:"민트",sign:"−"});
});

test("A deed previews the same route rent the server will apply only for its owning pair", () => {
  const g = new NightMarket(names, {die:()=>1});
  assert(g.act(0,g.view(0).moves[0].key));
  const current = snap(g);
  const preview = purchaseRentPreview(current, 2, 0)!;
  assert(preview.partner);
  assert(!preview.completes);
  g.titles[preview.partner.id] = {owner:0,level:0};
  const joined = purchaseRentPreview(snap(g), 2, 0)!;
  assert(joined.completes);
  assert.equal(joined.rent, preview.rent + 150000);
  assert(!purchaseRentPreview(snap(g), 2, 1)?.completes);
  const action = g.view(0).moves.find(m=>m.key.startsWith("marketBuy@"));
  assert(action && g.act(0,action.key));
  assert.equal(snap(g).rent[2], joined.rent);
});
