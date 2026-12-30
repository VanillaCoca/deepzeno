import { NewBoardClient } from "@/components/NewBoardClient";
import { DEMO_USERS } from "@/lib/demo-seed";
import { getServerLang } from "@/lib/lang-server";
import { getSessionFromServerCookies } from "@/lib/session";

export const dynamic = "force-dynamic";

function firstParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return (val[0] ?? "").trim();
  return (val ?? "").trim();
}

export default async function NewBoardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, lang, session] = await Promise.all([
    searchParams,
    getServerLang(),
    getSessionFromServerCookies(),
  ]);

  const queryName = firstParam(params.name);
  const queryCreator = firstParam(params.creator);

  const isDemoPreset =
    session !== null && DEMO_USERS.some((u) => u.userId === session.userId);
  const fallbackCreator = session && !isDemoPreset ? session.displayName : "";

  const autoSubmit = queryName.length > 0 && queryCreator.length > 0;

  return (
    <NewBoardClient
      initialLang={lang}
      initialName={queryName}
      initialCreator={queryCreator || fallbackCreator}
      autoSubmit={autoSubmit}
    />
  );
}
