import { HomeExperience } from "@/components/HomeExperience";
import { DEMO_USERS } from "@/lib/demo-seed";
import { getServerLang } from "@/lib/lang-server";
import { getSessionFromServerCookies } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [lang, session] = await Promise.all([
    getServerLang(),
    getSessionFromServerCookies(),
  ]);

  const isDemoPreset =
    session !== null && DEMO_USERS.some((u) => u.userId === session.userId);
  const initialDisplayName = session && !isDemoPreset ? session.displayName : "";

  return (
    <HomeExperience
      initialLang={lang}
      initialDisplayName={initialDisplayName}
    />
  );
}
