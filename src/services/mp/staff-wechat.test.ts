import { describe, expect, it, vi } from "vitest";
import { createGateway } from "../../../supabase/functions/mp-gateway/index";
import { createHash } from "node:crypto";

const id = "00000000-0000-4000-8000-000000000001";
const sid = "00000000-0000-4000-8000-000000000002";
const jwt = "header." + Buffer.from(JSON.stringify({sub:id,session_id:sid})).toString("base64url") + ".signature";
const email = "verified@example.invalid";
const bound = { linked:true, id, email };
const issued = { user:{ id, email, email_confirmed_at:"2026-01-01" }, access_token:jwt, refresh_token:"private", expires_in:3600 };

function setup(opts:{ links?:unknown[]; enabled?:boolean; result?:unknown; limited?:boolean } = {}) {
  const env:Record<string,string> = {
    WECHAT_APPID:"wx0123456789abcdef", WECHAT_APPSECRET:"fixture",
    MP_STAFF_WECHAT_ENABLED:opts.enabled===false?"0":"1",
    SUPABASE_URL:"https://qa.invalid", SUPABASE_SECRET_KEYS:'{"default":"sb_secret_fixture"}',
    SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_fixture"}',
  };
  const calls: {path:string; body:Record<string,unknown>}[] = [];
  const fetcher = vi.fn(async (url:URL, init?:RequestInit) => {
    const path=url.pathname;
    calls.push({ path, body:JSON.parse(String(init?.body ?? "{}")) });
    switch (path) {
      case "/rest/v1/rpc/mp_claim_public_rate_slot": return Response.json({allowed:!opts.limited,retryAfter:5});
      case "/sns/jscode2session": return Response.json({openid:"real-subject",session_key:"never-expose"});
      case "/auth/v1/user": return Response.json({id});
      case "/rest/v1/rpc/mp_staff_wechat_link": return Response.json(opts.links?.shift() ?? bound);
      case "/auth/v1/otp": return Response.json({});
      case "/auth/v1/verify": return Response.json(opts.result ?? issued);
      default: throw new Error("Unexpected call");
    }
  });
  const gateway=createGateway(key=>env[key],fetcher as typeof fetch);
  const send=(action:string, token="", otp="123456")=>gateway(new Request("https://qa.invalid/mp-gateway/staff/wechat",{
    method:"POST", headers:token?{authorization:"Bearer "+token}:{},
    body:JSON.stringify({action,code:"mock-code",otp,email:"untrusted@example.invalid",openid:"forged",actor:"wrong"}),
  }));
  return {calls,send};
}

describe("bound WeChat staff access",()=>{
  it("only uses verified JWT and code2session identities for account linking",async()=>{
    const {send,calls}=setup();
    const res=await send("bind",jwt);
    expect(await res.json()).toEqual({ok:true,value:{linked:true}});
    expect(calls.at(-1)?.body).toEqual({p_action:"bind",p_actor:id,p_session:sid,p_app_id:"wx0123456789abcdef",
      p_subject:createHash("sha256").update("wx0123456789abcdef:real-subject").digest("hex")});
  });
  it("does not grant staff sessions from consumer credentials or malformed codes",async()=>{
    const {send,calls}=setup();
    for (const action of ["bind","status","unbind"]) expect((await send(action,"mps_customer")).status).toBe(401);
    expect((await send("verify","","123")).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
  it("does not expose the bound address or create a second user",async()=>{
    const {send,calls}=setup();
    const res=await send("send");
    expect(await res.json()).toEqual({ok:true,value:{verificationRequired:true}});
    expect(calls.at(-1)).toEqual({path:"/auth/v1/otp",body:{email,create_user:false}});
  });
  it("requires both proofs and checks the binding again before issuing the session",async()=>{
    const {send,calls}=setup();
    const res=await send("verify");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).value.email).toBe(email);
    expect(calls.at(-2)?.body).toEqual({token:"123456",type:"email",email});
    expect((await setup({links:[bound,{linked:false}]}).send("verify")).status).toBe(401);
    expect((await setup({result:{...issued,user:{...issued.user,id:sid}}}).send("verify")).status).toBe(401);
  });
  it("rejects disabled, unbound, conflicted, stale or throttled operations", async()=>{
    expect((await setup({enabled:false}).send("send")).status).toBe(503);
    expect((await setup({links:[{linked:false}]}).send("send")).status).toBe(409);
    expect((await setup({links:[{error:"LINK_CONFLICT"}]}).send("bind",jwt)).status).toBe(409);
    expect((await setup({links:[{error:"REAUTH_REQUIRED"}]}).send("unbind",jwt)).status).toBe(403);
    const {send,calls}=setup({limited:true});
    expect((await send("send")).status).toBe(429);
    expect(calls).toHaveLength(1);
  });
});
