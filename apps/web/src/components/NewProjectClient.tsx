"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { COPY, type Lang, useLang } from "@/lib/i18n";

interface Props {
  initialLang: Lang;
  defaultName: string;
}

export function NewProjectClient({ initialLang, defaultName }: Props) {
  const router = useRouter();
  const { lang, toggleLang } = useLang(initialLang);
  const t = COPY[lang].newPage;

  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [creatorName, setCreatorName] = useState(defaultName);
  const [starter, setStarter] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          corePremise: goal.trim(),
          creatorName: creatorName.trim() || "Founder",
          initialDecisions: starter.trim()
            ? [
                {
                  title: starter.trim(),
                  status: "confirmed",
                  domain: "product",
                },
              ]
            : [],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.message || "Could not create workspace.");
        setSubmitting(false);
        return;
      }
      router.push(`/${json.slug}`);
    } catch {
      setError("Network error while creating workspace.");
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F7F4] text-[#121210] selection:bg-[#121210] selection:text-[#FFFFFF]">
      <div className="mx-auto max-w-[1040px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="relative border border-[#EAEAE5] bg-[#FFFFFF]">
          {/* Registration crosshairs */}
          <span aria-hidden className="pointer-events-none absolute -left-[5px] -top-[5px] font-mono text-[10px] leading-none text-[#121210]/35">+</span>
          <span aria-hidden className="pointer-events-none absolute -right-[5px] -top-[5px] font-mono text-[10px] leading-none text-[#121210]/35">+</span>
          <span aria-hidden className="pointer-events-none absolute -bottom-[5px] -left-[5px] font-mono text-[10px] leading-none text-[#121210]/35">+</span>
          <span aria-hidden className="pointer-events-none absolute -bottom-[5px] -right-[5px] font-mono text-[10px] leading-none text-[#121210]/35">+</span>

          {/* Top Bar */}
          <header className="flex items-center justify-between border-b border-[#EAEAE5] px-6 py-4 sm:px-10">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-[13px] font-medium text-[#5C5B57] transition-colors hover:text-[#121210]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t.backHome}
            </Link>
            <div className="flex items-center gap-4">
              <Link
                href="/zeno-demo"
                className="text-[12px] text-[#5C5B57] underline-offset-4 hover:text-[#121210] hover:underline"
              >
                {t.tryDemo}
              </Link>
              <button
                type="button"
                onClick={toggleLang}
                className="border border-[#EAEAE5] px-2.5 py-1 font-mono text-[11px] text-[#5C5B57] transition-colors hover:border-[#121210] hover:text-[#121210]"
              >
                {lang === "en" ? "中文" : "EN"}
              </button>
            </div>
          </header>

          {/* Main Grid */}
          <div className="grid gap-10 px-6 py-12 sm:px-10 sm:py-16 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
            <div>
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#7A7872]">
                <Plus className="h-3 w-3" />
                {t.eyebrow}
              </div>
              <h1 className="mt-4 text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[42px]">
                {t.headlinePrefix}{" "}
                <span className="font-serif font-normal italic">
                  {t.headlineItalic}
                </span>
              </h1>
              <p className="mt-5 max-w-sm text-[14px] leading-relaxed text-[#5C5B57]">
                {t.subtitle}
              </p>

              <div className="mt-10 border-t border-[#EAEAE5] pt-6">
                <div className="grid grid-cols-3 gap-4 font-mono text-[11px] text-[#7A7872]">
                  <div>
                    <div className="text-[#121210]">01</div>
                    <div className="mt-1">{lang === "zh" ? "待对齐" : "Open"}</div>
                  </div>
                  <div>
                    <div className="text-[#121210]">02</div>
                    <div className="mt-1">{lang === "zh" ? "已定" : "Decided"}</div>
                  </div>
                  <div>
                    <div className="text-[#121210]">03</div>
                    <div className="mt-1">{lang === "zh" ? "不做" : "Not doing"}</div>
                  </div>
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-[12px] font-medium text-[#121210]">
                  {t.projectNameLabel}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.projectNamePlaceholder}
                  className="mt-1.5 w-full border border-[#D8D7D0] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#121210]">
                  {t.yourNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder={t.yourNamePlaceholder}
                  className="mt-1.5 w-full border border-[#D8D7D0] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#121210]">
                  {t.goalLabel}
                </label>
                <textarea
                  rows={2}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder={t.goalPlaceholder}
                  className="mt-1.5 w-full resize-none border border-[#D8D7D0] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#121210]">
                  {t.starterLabel}
                </label>
                <input
                  type="text"
                  value={starter}
                  onChange={(e) => setStarter(e.target.value)}
                  placeholder={t.starterPlaceholder}
                  className="mt-1.5 w-full border border-[#D8D7D0] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:outline-none"
                />
              </div>

              {error ? (
                <div className="border border-[#B42318]/30 bg-[#FEF3F2] px-3.5 py-2.5 text-[13px] text-[#B42318]">
                  {error}
                </div>
              ) : null}

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting || !name.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 bg-[#121210] px-5 py-3 text-[13px] font-medium text-[#FFFFFF] transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  {submitting ? t.creating : t.createBtn}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
