"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { getCopy, type Lang } from "@/lib/i18n";
import { parseErrorMessage } from "./client-utils";

export function NewBoardModal({
  open,
  lang,
  defaultCreatorName,
  onClose,
}: {
  open: boolean;
  lang: Lang;
  defaultCreatorName: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const t = getCopy(lang);
  const [name, setName] = useState("");
  const [northStar, setNorthStar] = useState("");
  const [creatorName, setCreatorName] = useState(defaultCreatorName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCreatorName(defaultCreatorName);
    setError(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, defaultCreatorName, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(lang === "zh" ? "请填写看板名称。" : "Please enter a board name.");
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
          ...(northStar.trim() ? { north_star: northStar.trim() } : {}),
          ...(creatorName.trim() ? { creator_name: creatorName.trim() } : {}),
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
      onClose();
      router.push(`/${slug}`);
    } catch {
      setError(t.errors.network);
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-board-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#181715]/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[460px] rounded-[14px] bg-card border border-hairline shadow-[0_24px_56px_-16px_rgba(24,23,21,0.3)] p-6 animate-toast-in">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="new-board-modal-title"
              className="font-serif text-[1.45rem] leading-tight text-ink"
            >
              {t.newBoardModal.title}
            </h2>
            <p className="mt-1 text-[13px] text-ink-secondary">
              {t.newBoardModal.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.inspector.close}
            className="p-1.5 rounded-[7px] text-ink-muted hover:text-ink hover:bg-paper-subtle transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div>
            <label
              htmlFor="modal-board-name"
              className="block text-[12px] font-medium text-ink mb-1"
            >
              {t.newBoardModal.nameLabel}
            </label>
            <input
              id="modal-board-name"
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
              className="w-full px-3 py-2 rounded-[8px] bg-paper border border-hairline-strong text-[14px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="modal-creator-name"
              className="block text-[12px] font-medium text-ink mb-1"
            >
              {t.newBoardModal.yourNameLabel}
            </label>
            <input
              id="modal-creator-name"
              type="text"
              maxLength={60}
              value={creatorName}
              onChange={(e) => setCreatorName(e.target.value)}
              placeholder={t.newBoardModal.yourNamePlaceholder}
              className="w-full px-3 py-2 rounded-[8px] bg-paper border border-hairline-strong text-[14px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="modal-north-star"
              className="block text-[12px] font-medium text-ink mb-1"
            >
              {t.newBoardModal.northStarLabel}
            </label>
            <input
              id="modal-north-star"
              type="text"
              maxLength={400}
              value={northStar}
              onChange={(e) => setNorthStar(e.target.value)}
              placeholder={t.newBoardModal.northStarPlaceholder}
              className="w-full px-3 py-2 rounded-[8px] bg-paper border border-hairline-strong text-[13.5px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="px-3 py-2 rounded-[8px] bg-killed-tint border border-killed-border text-[12.5px] text-killed-ink"
            >
              {error}
            </p>
          )}

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[8px] text-[13px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-subtle transition-colors"
            >
              {t.inspector.close}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-ink text-paper text-[13px] font-medium hover:bg-[#2C2A27] disabled:opacity-60 transition-colors"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{submitting ? t.newBoardModal.creating : t.newBoardModal.create}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
