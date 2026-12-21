import test from "node:test";
import assert from "node:assert/strict";
import {approvedOrigin,releaseConfig} from "./release-config.mjs";
const appid="wx0000000000000001";
const env={MP_RELEASE_CHANNEL:"production",TARO_APP_API_BASE:"https://app.tbcoffeeos.com",MP_APPROVED_API_ORIGIN:"https://app.tbcoffeeos.com",MP_APPROVED_APPID:appid};
test("accepts confirmed production origin",()=>assert.equal(releaseConfig(env,appid).origin,env.TARO_APP_API_BASE));
test("rejects unsafe and compile-only origins",()=>{
 for(const origin of [undefined,"http://app.tbcoffeeos.com","https://api-preview.invalid","https://example.com","https://127.0.0.1","https://[::1]","https://localhost","https://app.tbcoffeeos.com:8443","https://u:p@app.tbcoffeeos.com","https://app.tbcoffeeos.com/api","https://app.tbcoffeeos.com?x=1","https://app.tbcoffeeos.com/#a","https://app.tbcoffeeos.com.invalid"]) assert.throws(()=>approvedOrigin(origin),String(origin));
});
test("rejects missing confirmations and mismatched channels",()=>{
 for(const override of [{MP_RELEASE_CHANNEL:undefined},{MP_APPROVED_APPID:undefined},{MP_APPROVED_API_ORIGIN:"https://other.tbcoffeeos.com"},{MP_RELEASE_CHANNEL:"experience"},{TARO_APP_API_BASE:"https://other.tbcoffeeos.com",MP_APPROVED_API_ORIGIN:"https://other.tbcoffeeos.com"}]) assert.throws(()=>releaseConfig({...env,...override},appid));
 assert.throws(()=>releaseConfig(env,"touristappid"));
});
test("experience separates API from production",()=>assert.equal(releaseConfig({...env,MP_RELEASE_CHANNEL:"experience",TARO_APP_API_BASE:"https://staging.tbcoffeeos.com",MP_APPROVED_API_ORIGIN:"https://staging.tbcoffeeos.com"},appid).channel,"experience"));

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("build wrapper guards and separates candidate from compiler output", {skip:process.platform==="win32"},()=>{
 const root=mkdtempSync(join(tmpdir(),"coffee-wechat-"));
 try {
  const scripts=join(root,"scripts"), bin=join(root,"bin");
  mkdirSync(scripts);mkdirSync(bin);
  for(const name of ["release-config.mjs","build-wechat-release.mjs","stamp-wechat-project.mjs"]){
    copyFileSync(fileURLToPath(new URL(name,import.meta.url)),join(scripts,name));
  }
  writeFileSync(join(root,"project.config.json"),JSON.stringify({appid,miniprogramRoot:"./dist",setting:{urlCheck:false}}));
  writeFileSync(join(bin,"npm"),"#!/bin/sh\nmkdir -p dist\necho '{}' > dist/app.json\nnode scripts/stamp-wechat-project.mjs\n",{mode:0o755});
  const run=(extra)=>spawnSync(process.execPath,[join(scripts,"build-wechat-release.mjs")],{cwd:root,env:{...process.env,...env,PATH:bin+":"+process.env.PATH,...extra},encoding:"utf8"});
  assert.notEqual(run({MP_APPROVED_APPID:""}).status,0);
  assert.equal(existsSync(join(root,"dist-release")),false);
  const result=run({});
  assert.equal(result.status,0,result.stderr);
  assert.equal(existsSync(join(root,"dist")),false);
  const project=JSON.parse(readFileSync(join(root,"dist-release","project.config.json"),"utf8"));
  assert.equal(project.appid,appid);assert.equal(project.setting.urlCheck,true);
  assert.notEqual(run({}).status,0);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test("lists missing experience confirmations together without disclosing AppID", () => {
  const config = { MP_RELEASE_CHANNEL: "experience", TARO_APP_API_BASE: "https://staging.tbcoffeeos.com" };
  assert.throws(() => releaseConfig(config, appid), error =>
    error.message.includes("MP_APPROVED_API_ORIGIN") && error.message.includes("MP_APPROVED_APPID") &&
    !error.message.includes(appid));
});
