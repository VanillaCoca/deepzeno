import { notFound } from "next/navigation";
import { DecisionBoard } from "@/components/DecisionBoard";
import { PrivateBoardGate } from "@/components/PrivateBoardGate";
import { getServerLang } from "@/lib/lang-server";
import {
  DEFAULT_DEMO_ACTOR,
  getSessionFromServerCookies,
  isDemoSlug,
} from "@/lib/session";
import { getStore } from "@/lib/store";
import { isBoardMember } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function BoardPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [{ slug }, lang, sessionActor] = await Promise.all([
    params,
    getServerLang(),
    getSessionFromServerCookies(),
  ]);

  const store = getStore();
  const data = await store.getBoard(slug);
  if (!data) {
    notFound();
  }

  const demo = isDemoSlug(slug);
  const authorized = demo || isBoardMember(data, sessionActor?.userId);

  // STRICT SECURITY: Never serialize decisions, invite_code, sync_token, or members to HTML for non-members!
  if (!authorized) {
    return <PrivateBoardGate initialLang={lang} />;
  }

  const actor = sessionActor ?? DEFAULT_DEMO_ACTOR;
  const boards = await store.listBoardsForUser(actor.userId);

  return (
    <DecisionBoard
      key={data.board.id}
      initialData={data}
      initialActor={actor}
      initialBoards={boards}
      initialLang={lang}
      isDemo={demo}
    />
  );
}
