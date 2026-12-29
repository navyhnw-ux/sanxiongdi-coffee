# 三兄弟咖啡 · 门店与豆单

基于 PR #47 的 9582244。采用 Nutlope/hallmark v2.0.0，固定提交 04977e15f3dfd6ee4b74c887dac3eb52665d6c92。项目内从本地固定版本执行 skills add，使用 SKILL、redesign、flow 中的 App screens、interaction-and-states 与 gates。Hallmark 仅用于检查与设计推演。保留三兄弟品牌资料，避免把营销页面结构套入员工工具。

## 复现工具
将 git clone https://github.com/Nutlope/hallmark.git 的独立检出切到上述提交，再从项目根执行 npx skills add /绝对路径/hallmark --skill hallmark -a codex -y。检查使用 node .agents/skills/hallmark/scripts/sloplint.mjs apps/miniprogram/src --scope app。不要把本地路径写入共享锁文件。

## 审计与改动
- 原员工端六项导航等宽单排，生产子模块含四字项。调整为自适应三列换行，按服务端既有权限控制入口。生豆、熟豆和配方沿用原筛选，仅提示实际可查字段，允许单击清空。在库和可用指标在搜索后仅汇总匹配批次并更新标签。
- 以 750 设计宽度为准，员工表单和主操作高度 92，辅助操作至少 84。数字等宽，长重量及名称允许换行。登录和工作台预留键盘间距及底部安全区。验证码倒计时以原 60 秒绝对截止时间计算，不替换原服务端校验。消费账号与员工会话不互通。
- 消费者端首页移除占据首屏的无图示意，首要操作直达豆单、次要操作进入批次溯源。状态由原接口读取，网络错误不与零库存并列误报。基础配色、数字与可交互状态在 app.css 统一。原微信控件保留；Web 专属检查无法完全适用于 WXSS 的 page 根令牌。
- 角色、写入幂等键、库存事务、上架条件、配方权限与价格均不更改。微信编译、H5、真实网关、真机及发布分开验收。
