"use client";

import { computeRedline } from "@zeno/core/browser";

interface RedlineDiffProps {
  original: string;
  proposed: string;
  label?: string;
}

export function RedlineDiff({ original, proposed, label }: RedlineDiffProps) {
  const segments = computeRedline(original, proposed);
  const hasChanges = segments.some((s) => s.type !== "unchanged");

  if (!hasChanges) {
    return (
      <div className="border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2 text-[13px] leading-relaxed text-[#5C5B57]">
        {label ? (
          <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
            {label}
          </div>
        ) : null}
        {proposed || original}
      </div>
    );
  }

  return (
    <div className="border border-[#EAEAE5] bg-[#FAFAF8] px-3.5 py-2.5 text-[13px] leading-relaxed">
      {label ? (
        <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
          {label}
        </div>
      ) : null}
      <p className="whitespace-pre-wrap break-words text-[#121210]">
        {segments.map((seg, i) => {
          if (seg.type === "deleted") {
            return (
              <del
                key={i}
                className="mx-0.5 bg-[#FEF3F2] px-1 text-[#B42318] line-through decoration-[#B42318]/60"
              >
                {seg.text}
              </del>
            );
          }
          if (seg.type === "inserted") {
            return (
              <ins
                key={i}
                className="mx-0.5 bg-[#121210] px-1 text-[#FFFFFF] no-underline"
              >
                {seg.text}
              </ins>
            );
          }
          return <span key={i}>{seg.text}</span>;
        })}
      </p>
    </div>
  );
}
