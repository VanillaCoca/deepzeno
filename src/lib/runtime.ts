import {
  DEMO_PROJECT_SLUG,
  MemoryStore,
  SupabaseStore,
  type ZenoStore,
} from "@zeno/core";

const globalForZeno = globalThis as unknown as {
  __zenoStore?: ZenoStore;
};

export function isSupabaseConfigured(): boolean {
  return (
    process.env.ZENO_ENABLE_SUPABASE === "1" &&
    Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.SUPABASE_SERVICE_ROLE_KEY
    )
  );
}

export function getZenoStore(): ZenoStore {
  if (!globalForZeno.__zenoStore) {
    if (isSupabaseConfigured()) {
      globalForZeno.__zenoStore = new SupabaseStore(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
      );
    } else {
      globalForZeno.__zenoStore = new MemoryStore(true);
    }
  }
  return globalForZeno.__zenoStore;
}

export function getDefaultProjectSlug(): string {
  return process.env.ZENO_DEFAULT_SLUG || DEMO_PROJECT_SLUG;
}
