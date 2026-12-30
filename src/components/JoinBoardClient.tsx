"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Link2Off, Loader2, Users } from "lucide-react";
import { getCopy, type Lang } from "@/lib/i18n";
import { BrandMark, LangToggle } from "./BrandMark";
import {
  getAvatarTone,
  getInitials,
  getShortName,
  parseErrorMessage,
  setLangCookie,
} from "./client-utils";

export interface PublicInviteSummary {
  code: string;
  boardName: string;
  northStar: string;
  memberCount: number;
  decisionCount: number;
  memberNames: string[];
}

export function JoinBoardClient({
  initialLang,
  summary,
  initialDisplayName,
}: {
  initialLang: Lang;
  summary: PublicInviteSummary | null;
  initialDisplayName: string;
}) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = getCopy(lang);

  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLangChange = useCallback((next: Lang) => {
    setLang(next);
    setLangCookie(next);
  }, []);

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!summary) return;
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError(lang === "zh" ? "请填写你的显示名称。" : "Please enter your name to join.");
      return;
    }

    setJoining(true);
    setError(null);

    try {
      const res = await fetch(`/api/join/${encodeURIComponent(summary.code)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: trimmed }),
      });

      if (!res.ok) {
        const msg = await parseErrorMessage(res, t.errors.generic);
        setError(msg);
        setJoining(false);
        return;
      }

      const data = (await res.json()) as { slug?: string; board?: { slug?: string } };
      const slug = data.slug ?? data.board?.slug;
      if (!slug) {
        setError(t.errors.generic);
        setJoining(false);
        return;
      }

      router.replace(`/${slug}`);
    } catch {
      setError(t.errors.network);
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <header className="h-14 border-b border-hairline bg-paper/92 backdrop-blur-md">
        <div className="max-w-[920px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 font-semibold text-[15.5px] tracking-[-0.02em] text-ink"
          >
            <BrandMark size={24} />
            <span>Zeno</span>
          </Link>
          <LangToggle lang={lang} onChange={handleLangChange} />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        {!summary ? (
          <div className="w-full max-w-[440px] rounded-[14px] bg-card border border-hairline shadow-[0_1px_2px_rgba(24,23,21,0.04),0_14px_32px_-16px_rgba(24,23,21,0.14)] p-7 sm:p-8 text-center">
            <div className="w-11 h-11 mx-auto rounded-full bg-killed-tint border border-killed-border flex items-center justify-center text-killed-ink mb-4">
              <Link2Off className="w-5 h-5" />
            </div>
            <h1 className="font-serif text-[1.55rem] leading-tight text-ink">
              {t.join.invalidTitle}
            </h1>
            <p className="mt-2.5 text-[14px] text-ink-secondary leading-relaxed">
              {t.join.invalidBody}
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-ink text-paper text-[13.5px] font-medium hover:bg-[#2C2A27] transition-colors"
              >
                {t.board.goHome}
              </Link>
              <Link
                href="/demo"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-paper border border-hairline-strong text-[13.5px] font-medium text-ink hover:bg-paper-subtle transition-colors"
              >
                {t.nav.demo}
              </Link>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-[460px] rounded-[14px] bg-card border border-hairline shadow-[0_1px_2px_rgba(24,23,21,0.04),0_14px_32px_-16px_rgba(24,23,21,0.14)] p-6 sm:p-8">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-decided-tint border border-decided-border text-decided-ink font-mono text-[10.5px] font-semibold tracking-[0.06em] uppercase">
              <Users className="w-3 h-3" />
              {t.join.eyebrow}
            </div>

            <h1 className="mt-3 font-serif text-[1.8rem] leading-[1.15] tracking-[-0.02em] text-ink">
              {summary.boardName}
            </h1>

            {summary.northStar && (
              <p className="mt-2.5 text-[14px] leading-relaxed text-ink-secondary border-l-2 border-hairline-strong pl-3">
                {summary.northStar}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-secondary">
              <span className="font-mono tabular-nums px-2.5 py-1 rounded-full bg-paper-subtle border border-hairline text-ink">
                {t.join.membersCount(summary.memberCount)} ·{" "}
                {t.join.decisionsCount(summary.decisionCount)}
              </span>

              {summary.memberNames.length > 0 && (
                <div className="flex items-center -space-x-1 pl-1">
                  {summary.memberNames.slice(0, 5).map((memberName, idx) => (
                    <span
                      key={`${memberName}-${idx}`}
                      title={memberName}
                      className={`w-6 h-6 rounded-full border ring-2 ring-card text-[11px] font-semibold inline-flex items-center justify-center ${getAvatarTone(memberName)}`}
                    >
                      {getInitials(memberName)}
                    </span>
                  ))}
                  {summary.memberNames.length <= 3 && (
                    <span className="pl-3 text-[12px] text-ink-muted">
                      {summary.memberNames.map(getShortName).join(", ")}
                    </span>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleJoin} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="join-display-name"
                  className="block text-[12.5px] font-medium text-ink mb-1.5"
                >
                  {t.join.nameLabel}
                </label>
                <input
                  id="join-display-name"
                  type="text"
                  required
                  autoFocus
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t.join.namePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-[9px] bg-paper border border-hairline-strong text-[14.5px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none transition-colors"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-[9px] bg-killed-tint border border-killed-border text-[13px] text-killed-ink"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={joining}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[9px] bg-ink text-paper text-[14px] font-medium hover:bg-[#2C2A27] disabled:opacity-60 transition-colors"
              >
                {joining ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.join.joiningCta}</span>
                  </>
                ) : (
                  <span>{t.join.joinCta}</span>
                )}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
