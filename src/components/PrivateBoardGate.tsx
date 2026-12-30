"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { getCopy, type Lang } from "@/lib/i18n";
import { BrandMark, LangToggle } from "./BrandMark";
import { setLangCookie } from "./client-utils";

export function PrivateBoardGate({ initialLang }: { initialLang: Lang }) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = getCopy(lang);

  const handleLangChange = useCallback((next: Lang) => {
    setLang(next);
    setLangCookie(next);
  }, []);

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
        <div className="w-full max-w-[440px] rounded-[14px] bg-card border border-hairline shadow-[0_1px_2px_rgba(24,23,21,0.04),0_14px_32px_-16px_rgba(24,23,21,0.14)] p-7 sm:p-8 text-center">
          <div className="w-11 h-11 mx-auto rounded-full bg-paper-subtle border border-hairline flex items-center justify-center text-ink-secondary mb-4">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="font-serif text-[1.6rem] leading-tight text-ink">
            {t.board.privateLockedTitle}
          </h1>
          <p className="mt-2.5 text-[14px] text-ink-secondary leading-relaxed">
            {t.board.privateLockedBody}
          </p>
          <p className="mt-2 text-[12.5px] text-ink-muted">
            {t.board.privateLockedHint}
          </p>

          <div className="mt-6 flex items-center justify-center gap-2.5">
            <Link
              href="/"
              className="inline-flex items-center justify-center px-4 py-2 rounded-[8px] bg-ink text-paper text-[13.5px] font-medium hover:bg-[#2C2A27] transition-colors"
            >
              {t.board.goHome}
            </Link>
            <Link
              href="/demo"
              className="inline-flex items-center justify-center px-4 py-2 rounded-[8px] bg-paper border border-hairline-strong text-[13.5px] font-medium text-ink hover:bg-paper-subtle transition-colors"
            >
              {t.nav.demo}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
