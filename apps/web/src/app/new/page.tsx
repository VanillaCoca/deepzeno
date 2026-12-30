import { getActorFromServerCookies, isPresetDemoUserId } from "@/lib/auth";
import { getServerLang } from "@/lib/lang-server";
import { NewProjectClient } from "@/components/NewProjectClient";

export const dynamic = "force-dynamic";

export default async function NewProjectPage() {
  const [lang, actor] = await Promise.all([
    getServerLang(),
    getActorFromServerCookies(),
  ]);

  const defaultName = isPresetDemoUserId(actor.userId)
    ? ""
    : actor.displayName;

  return <NewProjectClient initialLang={lang} defaultName={defaultName} />;
}
