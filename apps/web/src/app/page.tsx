import { LandingPage } from "@/components/LandingPage";
import { getDefaultProjectSlug } from "@/lib/runtime";

export default function HomePage() {
  return <LandingPage demoSlug={getDefaultProjectSlug()} />;
}
