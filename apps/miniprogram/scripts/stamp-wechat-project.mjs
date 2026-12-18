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
  appid: "touristappid",
  setting: { ...source.setting, urlCheck: true },
  description:
    "仅编译/模拟器验收，禁止上传；使用 build:weapp:release 生成独立候选。",
};

writeFileSync(join(dist, "project.config.json"), `${JSON.stringify(stamped, null, 2)}\n`);
console.log("已写入 dist/project.config.json，编译验收产物不得上传。");
