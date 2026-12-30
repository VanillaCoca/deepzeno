import { LANG_COOKIE, type Lang } from "@/lib/i18n";

/**
 * Copies text to clipboard safely on both HTTPS and non-HTTPS / sandboxed origins.
 * Falls back to execCommand("copy") and never throws an unhandled rejection.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

/**
 * Persists user language preference in the `zeno_lang` cookie and syncs `<html lang>`.
 */
export function setLangCookie(lang: Lang): void {
  if (typeof document === "undefined") return;
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = lang;
}

/**
 * Extracts a concise, human-friendly error message from a failed HTTP response.
 */
export async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const payload = (await res.json()) as { message?: unknown; error?: unknown };
      if (typeof payload.message === "string" && payload.message.trim()) {
        return payload.message.trim();
      }
      if (typeof payload.error === "string" && payload.error.trim()) {
        return payload.error.trim();
      }
    }
  } catch {
    // Ignore JSON parse failures
  }
  return fallback;
}

/**
 * Returns crisp avatar initials for Latin or CJK names
 * (e.g. "Lin · Product" -> "L", "Alex Rivera" -> "AR", "阿明 · 研发" -> "阿").
 */
export function getInitials(displayName: string): string {
  const cleaned = displayName.split(/[·•|—\-]/)[0]?.trim() ?? displayName.trim();
  if (!cleaned) return "?";
  const firstChar = Array.from(cleaned)[0] ?? "?";
  if (/[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/.test(firstChar)) {
    return firstChar;
  }
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const a = words[0]?.[0] ?? "";
    const b = words[1]?.[0] ?? "";
    return `${a}${b}`.toUpperCase();
  }
  return firstChar.toUpperCase();
}

/**
 * Short human display name for compact chips (e.g. "Lin · Product" -> "Lin").
 */
export function getShortName(displayName: string): string {
  const first = displayName.split(/[·•|]/)[0]?.trim();
  return first && first.length > 0 ? first : displayName.trim();
}

const AVATAR_TONES = [
  "bg-[#F5EBDC] text-[#8A4D08] border-[#E6D0B0]",
  "bg-[#E2F1E8] text-[#146C43] border-[#BEDEC9]",
  "bg-[#F6E5E2] text-[#9E2A20] border-[#E8C5BF]",
  "bg-[#E6EAF4] text-[#2F446E] border-[#C9D2E6]",
  "bg-[#EEE8F2] text-[#5B3E70] border-[#D9CBE3]",
] as const;

export function getAvatarTone(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? AVATAR_TONES[0];
}

/**
 * Compact bilingual relative timestamp ("just now", "4m ago", "Dec 29" / "刚刚", "4 分钟前", "12月29日").
 */
export function formatRelativeTime(iso: string, lang: Lang): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));

  if (diffSec < 45) {
    return lang === "zh" ? "刚刚" : "just now";
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === "zh" ? `${diffMin} 分钟前` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return lang === "zh" ? `${diffHr} 小时前` : `${diffHr}h ago`;
  }
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) {
    return lang === "zh" ? `${diffDay} 天前` : `${diffDay}d ago`;
  }

  const d = new Date(ts);
  if (lang === "zh") {
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[d.getMonth()] ?? ""} ${d.getDate()}`;
}

/**
 * Splits pasted multi-line text into clean non-empty decision titles,
 * stripping leading list bullets ("- ", "* ", "• ", "1. ", "[ ] ").
 */
export function parseBulkLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^([-*•·]|\d+[.)]|\[[ xX]?\])\s+/, "")
        .trim(),
    )
    .filter((line) => line.length > 0);
}
