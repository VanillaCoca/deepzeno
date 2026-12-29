"use client";

import { computeRedline } from "@zeno/core/browser";

export function RedlineDiff({
  oldText,
  newText,
  label,
}: {
  oldText: string;
  newText: string;
  label?: string;
}) {
  const segments = computeRedline(oldText, newText);
  return (
    <div className="redline-box">
      {label ? (
        <div
          className="section-eyebrow"
          style={{ marginBottom: 4, fontSize: 10 }}
        >
          {label}
        </div>
      ) : null}
      <div>
        {segments.map((seg, idx) => {
          if (seg.type === "deleted") {
            return (
              <del key={idx} className="redline-del">
                {seg.text}
              </del>
            );
          }
          if (seg.type === "inserted") {
            return (
              <ins
                key={idx}
                className="redline-ins"
                style={{ textDecoration: "none" }}
              >
                {seg.text}
              </ins>
            );
          }
          return <span key={idx}>{seg.text}</span>;
        })}
      </div>
    </div>
  );
}
