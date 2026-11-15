"use client";

import { createBrowserClient } from "@supabase/ssr";
import {
  getSupabasePublishableKey,
  getSupabaseUrl,
  isSupabaseConfigured,
} from "./env";

export function createBrowserSupabaseClient() {
  if (!isSupabaseConfigured()) {
    throw new Error("未配置 Supabase：请设置 NEXT_PUBLIC_SUPABASE_URL 与可发布密钥");
  }
  return createBrowserClient(getSupabaseUrl()!, getSupabasePublishableKey()!);
}
