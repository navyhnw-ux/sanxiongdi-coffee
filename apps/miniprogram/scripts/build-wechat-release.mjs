import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { releaseConfig } from "./release-config.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = JSON.parse(readFileSync(join(root,"project.config.json"),"utf8"));
const config = releaseConfig(process.env,source.appid);
const dist = join(root,"dist");
const output = join(root,"dist-release");
if (existsSync(output)) throw Error("dist-release 已存在，请归档上一次候选包后再构建");
rmSync(dist,{recursive:true,force:true});
const executable = process.platform === "win32" ? "npm.cmd" : "npm";
const result = spawnSync(executable,["run","build:weapp"],{
  cwd:root,stdio:"inherit",
  env:{...process.env,TARO_APP_API_BASE:config.origin},
  shell:process.platform==="win32"
});
if (result.error || result.status !== 0) throw Error("微信候选构建失败");
const project = JSON.parse(readFileSync(join(dist,"project.config.json"),"utf8"));
if (!existsSync(join(dist,"app.json")) || project.appid !== "touristappid") throw Error("未取得新的编译产物");
writeFileSync(join(dist,"project.config.json"), JSON.stringify({...project,appid:config.appid,setting:{...project.setting,urlCheck:true},description:"待真机验收的 "+config.channel+" 候选构建；禁止跳过服务器域名及支付验收"},null,2)+"\n");
renameSync(dist,output);
console.log("已生成 dist-release（仅候选；此脚本不会上传或发布）。");
