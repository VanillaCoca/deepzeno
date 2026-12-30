import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/runtime";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "zeno-v2",
    version: "2.0.0",
    storage: isSupabaseConfigured() ? "supabase" : "memory-demo",
    anthropicConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
    timestamp: new Date().toISOString(),
  });
}
