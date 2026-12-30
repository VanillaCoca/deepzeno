import { LandingPage } from "@/components/LandingPage";
import { getServerLang } from "@/lib/lang-server";
import { getDefaultProjectSlug } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const lang = await getServerLang();
  return <LandingPage demoSlug={getDefaultProjectSlug()} initialLang={lang} />;
}
