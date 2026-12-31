// Read-only after build:weapp:release. No login, upload, or platform calls.
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { releaseConfig } from "../apps/miniprogram/scripts/release-config.mjs";

export function checkWechatArtifact(dir, config) {
  const read = name => readFileSync(join(dir,name),"utf8");
  const project = JSON.parse(read("project.config.json"));
  if (project.appid !== config.appid || project.setting?.urlCheck !== true ||
      project.miniprogramRoot !== "./" || project.compileType !== "miniprogram")
    throw Error("微信包身份或域名检查设置不符");
  for (const file of readdirSync(dir,{recursive:true,withFileTypes:true})) {
    if (file.isSymbolicLink() || /^(project\.private\.config\.json|\.env(?:\..*)?)$|\.(map|pem|key)$/i.test(file.name))
      throw Error("产物存在私有配置、调试文件或链接");
  }
  const pages = JSON.parse(read("app.json")).pages;
  if (!Array.isArray(pages) || !pages.length || new Set(pages).size !== pages.length)
    throw Error("主包页面清单为空或重复");
  for (const page of pages) {
    if (typeof page !== "string" || !/^pages\/(?:[\w-]+\/)*[\w-]+$/.test(page)) throw Error("非法页面路径");
    for (const ext of [".js",".wxml"]) {
      if (!read(page+ext).trim()) throw Error("页面产物为空");
    }
  }
  // Taro emits the shared API origin as a quoted literal in common.js.
  const origins = [...read("common.js").matchAll(/["'](https?:\/\/[^"'\s/]+)\/?["']/g)].map(m=>m[1]);
  if (!origins.includes(config.origin) || origins.some(origin=>origin!==config.origin))
    throw Error("公共模块缺少已确认 API 域名或混入其他域名");
  return pages.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = fileURLToPath(new URL("../apps/miniprogram/",import.meta.url));
  const source = JSON.parse(readFileSync(join(base,"project.config.json"),"utf8"));
  const config = releaseConfig(process.env,source.appid);
  const count = checkWechatArtifact(join(base,"dist-release"),config);
  console.log("微信候选静态检查通过，主包页面数", count, "。尚需平台域名、备案、隐私和真机验证。");
}
