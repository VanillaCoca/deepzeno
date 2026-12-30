import { cookies, headers } from "next/headers";
import type { Lang } from "./i18n";

export async function getServerLang(): Promise<Lang> {
  const cookieStore = await cookies();
  const explicit = cookieStore.get("zeno_lang")?.value;
  if (explicit === "zh" || explicit === "en") return explicit;

  const hdrs = await headers();
  const accept = (hdrs.get("accept-language") ?? "").toLowerCase();
  const zhIdx = accept.indexOf("zh");
  const enIdx = accept.indexOf("en");
  if (zhIdx >= 0 && (enIdx < 0 || zhIdx < enIdx)) {
    return "zh";
  }
  return "en";
}
