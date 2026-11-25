# 脱敏副本，不是原始备份

原始 tar 保留在 box，不改动、不公开交付（含合成账号 bcrypt 密码哈希）。本副本删除 data.json 内 8 个 encrypted_password 字段；SQL/schema 等保留。原始 MANIFEST 只作历史参考，不能用来验证修改后的 data.json；本副本 MANIFEST.sha256 是新校验清单。

该副本不是可验证等价的原始恢复输入，不能拿它声称原备份已完整交付、Auth 能恢复或原始 SHA-256 不变。本轮未恢复/测试。
