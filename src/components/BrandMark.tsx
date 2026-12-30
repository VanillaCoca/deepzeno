"use client";

import type { Lang } from "@/lib/i18n";

export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0 block"
    >
      <rect width="32" height="32" rx="7" fill="#181715" />
      <path
        d="M8 8.5H24V11.2L12.6 20.8H24V23.5H8V20.8L19.4 11.2H8V8.5Z"
        fill="#FAF9F5"
      />
    </svg>
  );
}

export function LangToggle({
  lang,
  onChange,
}: {
  lang: Lang;
  onChange: (next: Lang) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center p-[2px] rounded-[7px] bg-paper-subtle border border-hairline shrink-0"
    >
      <button
        type="button"
        onClick={() => onChange("en")}
        aria-pressed={lang === "en"}
        className={`px-2 py-1 text-[11.5px] font-medium leading-none rounded-[5px] transition-all ${
          lang === "en"
            ? "bg-card text-ink shadow-[0_1px_2px_rgba(24,23,21,0.08)]"
            : "text-ink-muted hover:text-ink"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => onChange("zh")}
        aria-pressed={lang === "zh"}
        className={`px-2 py-1 text-[11.5px] font-medium leading-none rounded-[5px] transition-all ${
          lang === "zh"
            ? "bg-card text-ink shadow-[0_1px_2px_rgba(24,23,21,0.08)]"
            : "text-ink-muted hover:text-ink"
        }`}
      >
        中文
      </button>
    </div>
  );
}
