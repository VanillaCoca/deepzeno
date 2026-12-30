import { resolve } from "node:path";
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
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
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
      const dataFile =
        process.env.ZENO_DATA_FILE ||
        resolve(process.cwd(), ".zeno-data/store.json");
      globalForZeno.__zenoStore = new MemoryStore(true, dataFile);
    }
  }
  return globalForZeno.__zenoStore;
}

export function getDefaultProjectSlug(): string {
  return process.env.ZENO_DEFAULT_SLUG || DEMO_PROJECT_SLUG;
}
