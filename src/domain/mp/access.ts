/** 小程序 BFF 与工作室成员会话必须分开。 */

export function isMiniProgramBffPath(pathname: string): boolean {
  return pathname === "/api/mp" || pathname.startsWith("/api/mp/");
}

export function isMiniProgramSessionToken(token: string): boolean {
  return token.startsWith("mps_") || token.startsWith("mpr_");
}

export function isMiniProgramAuthorization(header: string | null | undefined): boolean {
  if (!header) return false;
  const match = /^Bearer\s+(\S+)/i.exec(header.trim());
  return Boolean(match?.[1] && isMiniProgramSessionToken(match[1]));
}

/**
 * 消费者账号永远不能读取工作室成员。
 * 这个函数固定返回 false，调用方不得另开通路。
 */
export function consumerMayReadStudioMembers(): false {
  return false;
}
