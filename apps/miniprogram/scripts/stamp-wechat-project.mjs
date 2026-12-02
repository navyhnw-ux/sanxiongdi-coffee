import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

if (!existsSync(dist)) {
  console.error("dist 不存在。先完成 taro build --type weapp。");
  process.exit(1);
}

const source = JSON.parse(readFileSync(join(root, "project.config.json"), "utf8"));
const stamped = {
  ...source,
  miniprogramRoot: "./",
  description:
    "微信小程序构建产物。用微信开发者工具打开本目录。appid 仍是游客占位，上传前改成公众平台里的小程序 AppID。不要把 AppSecret 写进本目录。",
};

writeFileSync(join(dist, "project.config.json"), `${JSON.stringify(stamped, null, 2)}\n`);
console.log("已写入 dist/project.config.json，微信开发者工具导入 apps/miniprogram/dist。");
