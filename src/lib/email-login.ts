import type { SupabaseClient } from "@supabase/supabase-js";

type LoginAuth = Pick<SupabaseClient["auth"], "signInWithOtp">;

/** Only explicit registration creates users. Keep the response neutral for unknown accounts. */
export async function requestLoginCode(auth: LoginAuth, email: string, emailRedirectTo: string) {
  const { error } = await auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo },
  });
  if (!error || ["user_not_found", "otp_disabled", "signup_disabled"].includes(error.code ?? "")) {
    return null;
  }
  return error;
}

export function mailRetrySeconds(until: number, now: number) {
  return Math.max(0, Math.min(60, Math.ceil((until - now) / 1000)));
}
