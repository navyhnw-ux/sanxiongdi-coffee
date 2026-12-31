import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,mkdirSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {checkWechatArtifact} from "./check-wechat-artifact.mjs";

test("release audit detects stale output, unsafe settings, missing pages and debug artifacts", t=>{
  const dir=mkdtempSync(join(tmpdir(),"wechat-check-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const put=(name,value)=>writeFileSync(join(dir,name),JSON.stringify(value));
  const config={appid:"wx1234567890123456",origin:"https://qa.invalid"};
  const project={appid:config.appid,setting:{urlCheck:true},miniprogramRoot:"./",compileType:"miniprogram"};
  const check=()=>checkWechatArtifact(dir,config);
  mkdirSync(join(dir,"pages"));
  put("app.json",{pages:["pages/home"]});
  put("project.config.json",project);
  put("common.js",config.origin);
  put("pages/home.js","fixture");
  assert.throws(check,/ENOENT/);
  put("pages/home.wxml","fixture");
  assert.equal(check(),1);
  put("common.js",[config.origin,"https://app.tbcoffeeos.com"]);
  assert.throws(check,/域名/);
  put("common.js",config.origin+".other");
  assert.throws(check,/域名/);
  put("common.js",config.origin);
  for(const change of [{setting:{urlCheck:false}},{appid:"touristappid"}]){
    put("project.config.json",{...project,...change});
    assert.throws(check,/身份/);
  }
  put("project.config.json",project);
  put("project.private.config.json",{});
  assert.throws(check,/私有/);
});
