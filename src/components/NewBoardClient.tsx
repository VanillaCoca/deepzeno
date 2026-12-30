"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { getCopy, type Lang } from "@/lib/i18n";
import { BrandMark, LangToggle } from "./BrandMark";
import { parseErrorMessage, setLangCookie } from "./client-utils";

export function NewBoardClient({
  initialLang,
  initialName,
  initialCreator,
  autoSubmit,
}: {
  initialLang: Lang;
  initialName: string;
  initialCreator: string;
  autoSubmit: boolean;
}) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = getCopy(lang);

  const [name, setName] = useState(initialName);
  const [creatorName, setCreatorName] = useState(initialCreator);
  const [northStar, setNorthStar] = useState("");
  const [submitting, setSubmitting] = useState(autoSubmit);
  const [error, setError] = useState<string | null>(null);
  const autoTriggeredRef = useRef(false);

  const handleLangChange = useCallback((next: Lang) => {
    setLang(next);
    setLangCookie(next);
  }, []);

  const submitBoard = useCallback(
    async (payload: { name: string; creatorName: string; northStar: string }) => {
      const trimmedName = payload.name.trim();
      const trimmedCreator = payload.creatorName.trim();
      const trimmedStar = payload.northStar.trim();

      if (!trimmedName) {
        setError(
          lang === "zh" ? "请填写项目或看板名称。" : "Please enter a project or board name.",
        );
        setSubmitting(false);
        return;
      }

      setSubmitting(true);
      setError(null);

      try {
        const res = await fetch("/api/boards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmedName,
            ...(trimmedStar ? { north_star: trimmedStar } : {}),
            ...(trimmedCreator ? { creator_name: trimmedCreator } : {}),
          }),
        });

        if (!res.ok) {
          const msg = await parseErrorMessage(res, t.errors.generic);
          setError(msg);
          setSubmitting(false);
          return;
        }

        const data = (await res.json()) as { board?: { slug?: string } };
        const slug = data.board?.slug;
        if (!slug) {
          setError(t.errors.generic);
          setSubmitting(false);
          return;
        }

        router.replace(`/${slug}`);
      } catch {
        setError(t.errors.network);
        setSubmitting(false);
      }
    },
    [lang, router, t.errors.generic, t.errors.network],
  );

  // Seamless handoff from deepzeno.ai (/new?name=...&creator=...)
  useEffect(() => {
    if (!autoSubmit || autoTriggeredRef.current) return;
    autoTriggeredRef.current = true;
    void submitBoard({
      name: initialName,
      creatorName: initialCreator,
      northStar: "",
    });
  }, [autoSubmit, initialCreator, initialName, submitBoard]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitBoard({ name, creatorName, northStar });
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

          <div className="flex items-center gap-2.5">
            <LangToggle lang={lang} onChange={handleLangChange} />
            <Link
              href="/demo"
              className="px-2.5 py-1.5 rounded-[7px] text-[13px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-subtle transition-colors"
            >
              {t.nav.demo}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        {autoSubmit && submitting && !error ? (
          <div className="w-full max-w-[440px] rounded-[14px] bg-card border border-hairline shadow-[0_1px_2px_rgba(24,23,21,0.04),0_14px_32px_-16px_rgba(24,23,21,0.14)] p-8 text-center">
            <div className="w-11 h-11 mx-auto rounded-full bg-paper-subtle border border-hairline flex items-center justify-center mb-4">
              <Loader2 className="w-5 h-5 text-ink animate-spin" />
            </div>
            <h1 className="font-serif text-[1.45rem] leading-tight text-ink">
              {t.newBoardModal.creating}
            </h1>
            <p className="mt-2 text-[14px] text-ink-secondary">
              {lang === "zh"
                ? `正在为「${initialName}」创建实时决策看板…`
                : `Setting up live board "${initialName}"…`}
            </p>
          </div>
        ) : (
          <div className="w-full max-w-[480px] rounded-[14px] bg-card border border-hairline shadow-[0_1px_2px_rgba(24,23,21,0.04),0_14px_32px_-16px_rgba(24,23,21,0.14)] p-6 sm:p-8">
            <p className="font-mono text-[11px] font-medium tracking-[0.07em] uppercase text-ink-muted">
              ZENO · NEW BOARD
            </p>
            <h1 className="mt-2 font-serif text-[1.75rem] leading-[1.15] tracking-[-0.02em] text-ink">
              {t.newBoardModal.title}
            </h1>
            <p className="mt-2 text-[14px] text-ink-secondary leading-relaxed">
              {t.newBoardModal.subtitle}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="new-board-name"
                  className="block text-[12.5px] font-medium text-ink mb-1.5"
                >
                  {t.newBoardModal.nameLabel}
                </label>
                <input
                  id="new-board-name"
                  type="text"
                  required
                  autoFocus
                  maxLength={80}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t.newBoardModal.namePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-[9px] bg-paper border border-hairline-strong text-[14.5px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="new-board-creator"
                  className="block text-[12.5px] font-medium text-ink mb-1.5"
                >
                  {t.newBoardModal.yourNameLabel}
                </label>
                <input
                  id="new-board-creator"
                  type="text"
                  maxLength={60}
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder={t.newBoardModal.yourNamePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-[9px] bg-paper border border-hairline-strong text-[14.5px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="new-board-star"
                  className="block text-[12.5px] font-medium text-ink mb-1.5"
                >
                  {t.newBoardModal.northStarLabel}
                </label>
                <input
                  id="new-board-star"
                  type="text"
                  maxLength={400}
                  value={northStar}
                  onChange={(e) => setNorthStar(e.target.value)}
                  placeholder={t.newBoardModal.northStarPlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-[9px] bg-paper border border-hairline-strong text-[14px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none transition-colors"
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
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[9px] bg-ink text-paper text-[14px] font-medium hover:bg-[#2C2A27] disabled:opacity-60 transition-colors"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{submitting ? t.newBoardModal.creating : t.newBoardModal.create}</span>
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-hairline flex items-center justify-between text-[12.5px] text-ink-muted">
              <Link href="/" className="hover:text-ink transition-colors">
                ← {t.board.goHome}
              </Link>
              <Link
                href="/demo"
                className="inline-flex items-center gap-1 hover:text-ink transition-colors"
              >
                {t.nav.demo}
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
