"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Users } from "lucide-react";
import { COPY, type Lang, useLang } from "@/lib/i18n";

interface Props {
  initialLang: Lang;
  inviteCode: string;
  project: {
    id: string;
    slug: string;
    name: string;
    core_premise: string;
  } | null;
  memberCount: number;
  decisionCount: number;
  memberNames: string[];
  defaultName: string;
}

export function JoinProjectClient({
  initialLang,
  inviteCode,
  project,
  memberCount,
  decisionCount,
  memberNames,
  defaultName,
}: Props) {
  const router = useRouter();
  const { lang, toggleLang } = useLang(initialLang);
  const t = COPY[lang].joinPage;

  const [displayName, setDisplayName] = useState(defaultName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/join/${encodeURIComponent(inviteCode)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.message || "Could not join workspace.");
        setSubmitting(false);
        return;
      }
      router.push(`/${json.slug}`);
    } catch {
      setError("Network error while joining workspace.");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F7F4] px-4 py-10 text-[#121210]">
      <div className="relative w-full max-w-[480px] border border-[#EAEAE5] bg-[#FFFFFF]">
        <span aria-hidden className="pointer-events-none absolute -left-[5px] -top-[5px] font-mono text-[10px] leading-none text-[#121210]/35">+</span>
        <span aria-hidden className="pointer-events-none absolute -right-[5px] -top-[5px] font-mono text-[10px] leading-none text-[#121210]/35">+</span>
        <span aria-hidden className="pointer-events-none absolute -bottom-[5px] -left-[5px] font-mono text-[10px] leading-none text-[#121210]/35">+</span>
        <span aria-hidden className="pointer-events-none absolute -bottom-[5px] -right-[5px] font-mono text-[10px] leading-none text-[#121210]/35">+</span>

        <div className="flex items-center justify-between border-b border-[#EAEAE5] px-6 py-4">
          <Link href="/" className="font-semibold tracking-tight text-[14px]">
            Zeno
          </Link>
          <button
            type="button"
            onClick={toggleLang}
            className="border border-[#EAEAE5] px-2.5 py-1 font-mono text-[11px] text-[#5C5B57] transition-colors hover:border-[#121210] hover:text-[#121210]"
          >
            {lang === "en" ? "中文" : "EN"}
          </button>
        </div>

        <div className="px-6 py-8 sm:px-8 sm:py-10">
          {!project ? (
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">
                {t.invalidTitle}
              </h1>
              <p className="mt-2 text-[14px] text-[#5C5B57]">{t.invalidBody}</p>
              <Link
                href="/"
                className="mt-6 inline-flex items-center gap-2 bg-[#121210] px-4 py-2.5 text-[13px] font-medium text-[#FFFFFF]"
              >
                {t.backHome}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[#7A7872]">
                <Users className="h-3.5 w-3.5" />
                {t.eyebrow}
              </div>

              <p className="mt-4 text-[13px] text-[#5C5B57]">{t.invitedTo}</p>
              <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-[-0.02em]">
                {project.name}
              </h1>

              {project.core_premise ? (
                <p className="mt-3 border-l border-[#D8D7D0] pl-3 text-[13px] leading-relaxed text-[#5C5B57]">
                  {project.core_premise}
                </p>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-2 border-y border-[#EAEAE5] py-3 font-mono text-[11px] text-[#5C5B57]">
                <span>{t.membersStat(memberCount, decisionCount)}</span>
                {memberNames.length > 0 ? (
                  <span className="text-[#9A9891]">
                    · {memberNames.slice(0, 4).join(", ")}
                  </span>
                ) : null}
              </div>

              <form onSubmit={handleJoin} className="mt-6 space-y-4">
                <div>
                  <label className="block text-[12px] font-medium text-[#121210]">
                    {t.yourNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t.yourNamePlaceholder}
                    className="mt-1.5 w-full border border-[#D8D7D0] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:outline-none"
                  />
                </div>

                {error ? (
                  <div className="border border-[#B42318]/30 bg-[#FEF3F2] px-3 py-2 text-[13px] text-[#B42318]">
                    {error}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting || !displayName.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 bg-[#121210] px-5 py-3 text-[13px] font-medium text-[#FFFFFF] transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  {submitting ? t.joining : t.joinBtn}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
