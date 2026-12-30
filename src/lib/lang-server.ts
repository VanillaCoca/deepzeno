import { cookies, headers } from "next/headers";
import { detectLangFromAcceptHeader, LANG_COOKIE, type Lang } from "./i18n";

export async function getServerLang(): Promise<Lang> {
  const cookieStore = await cookies();
  const explicit = cookieStore.get(LANG_COOKIE)?.value;
  if (explicit === "zh" || explicit === "en") {
    return explicit;
  }

  const hdrs = await headers();
  return detectLangFromAcceptHeader(hdrs.get("accept-language"));
}
