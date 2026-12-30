import { JoinBoardClient, type PublicInviteSummary } from "@/components/JoinBoardClient";
import { DEMO_USERS } from "@/lib/demo-seed";
import { getServerLang } from "@/lib/lang-server";
import { getSessionFromServerCookies } from "@/lib/session";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function JoinBoardPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const [{ code }, lang, session] = await Promise.all([
    params,
    getServerLang(),
    getSessionFromServerCookies(),
  ]);

  const data = await getStore().getBoardByInviteCode(code);

  // SECURITY: Never serialize private decisions, sync_token, or activities to HTML.
  const summary: PublicInviteSummary | null = data
    ? {
        code,
        boardName: data.board.name,
        northStar: data.board.north_star,
        memberCount: data.members.length,
        decisionCount: data.decisions.filter((d) => d.archived_at === null).length,
        memberNames: data.members.map((m) => m.display_name).slice(0, 6),
      }
    : null;

  const isDemoPreset =
    session !== null && DEMO_USERS.some((u) => u.userId === session.userId);
  const initialDisplayName = session && !isDemoPreset ? session.displayName : "";

  return (
    <JoinBoardClient
      initialLang={lang}
      summary={summary}
      initialDisplayName={initialDisplayName}
    />
  );
}
