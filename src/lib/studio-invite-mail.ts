export async function deliverStudioInvite(email: string, link: string): Promise<"sent" | "unconfigured" | "failed"> {
  const apiKey = process.env.STUDIO_INVITE_RESEND_KEY;
  const from = process.env.STUDIO_INVITE_FROM;
  if (!apiKey || !from) return "unconfigured";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [email], subject: "三兄弟咖啡 OS 工作室邀请",
        text: `你收到一份工作室邀请。请用此邮箱登录或注册后打开以下链接。\n\n${link}\n\n若不认识邀请方，可以忽略此邮件。`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
