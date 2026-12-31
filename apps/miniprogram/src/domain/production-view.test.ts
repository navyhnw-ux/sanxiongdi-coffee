import test from "node:test";
import assert from "node:assert/strict";
import { planOverview, roastPreview, stepScore, validScore } from "./production-view.ts";

test("combine repeated inputs in one bin but keep separate bins independent", () => {
  const a = { lot: "l", location: "a", grams: "510" };
  const stock = ["a","b"].map(locationId => ({lotId:"l",locationId,available:1000}));
  assert.deepEqual(planOverview([a,a,{...a, location:"b"}], stock), {grams:1530, over:[true,true,false]});
  assert.deepEqual(planOverview([a], []), {grams:510, over:[true]});
});

test("loss is based on net issued mass and cannot be negative", () => {
  assert.deepEqual(roastPreview(850, "730"), {grams:120,percent:"14.1"});
  assert.deepEqual(roastPreview(850, "850"), {grams:0,percent:"0.0"});
  for (const raw of ["","0","851","-1","9.5"]) assert.equal(roastPreview(850,raw),null);
  assert.equal(roastPreview(0, "1"),null);
});

test("cup scores must use the selected template's origin, range and step", () => {
  const attr={min:5.25,max:9.75,step:0.5};
  assert.ok(validScore("6.75",attr));
  for (const v of ["6.50","", "NaN","1e1","5.0","10.25","7."]) assert.equal(validScore(v,attr),false);
  assert.equal(validScore("6.75",{...attr,step:0}),false);
  assert.equal(validScore("0", {min:0,max:1,step:0.1}),true);
});

test("stepping does not introduce decimal drift or silently repair an invalid score", () => {
  const attr={min:0,max:1,step:0.1};
  assert.equal(stepScore("0.2",attr,1),"0.3");
  assert.equal(stepScore("0",attr,-1),"0");
  assert.equal(stepScore("1",attr,1),"1");
  assert.equal(stepScore("0.24",attr,-1),"0.24");
});
