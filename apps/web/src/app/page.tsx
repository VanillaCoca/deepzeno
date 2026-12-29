import { redirect } from "next/navigation";
import { getDefaultProjectSlug } from "@/lib/runtime";

export default function HomePage() {
  redirect(`/${getDefaultProjectSlug()}`);
}
