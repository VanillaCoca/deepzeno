import type { DecisionEvent, DecisionProposal, ProjectMember } from "../types";

export interface ReEntryOverturnItem {
  event_id: number;
  trunk_version: number;
  node_id: string | null;
  short_id: string | null;
  title: string;
  old_title: string | null;
  change_summary: string;
  actor_user_id: string;
  actor_name: string;
  overturned_your_rule: boolean;
  created_at: string;
}

export interface ReEntryDelta {
  should_show: boolean;
  from_version: number;
  to_version: number;
  /** Section 1: Waiting on your call (co-sign requests + overturns targeting your rules) */
  overturns: ReEntryOverturnItem[];
  awaiting_cosign: DecisionProposal[];
  pending_proposals_count: number;
  /** Section 2: Other partner commits since watermark, ordered by consequence */
  other_changes: Array<{
    event_id: number;
    trunk_version: number;
    event_type: DecisionEvent["event_type"];
    short_id: string | null;
    change_summary: string;
    actor_name: string;
    created_at: string;
  }>;
  truncated_other_count: number;
}

const EVENT_CONSEQUENCE_RANK: Record<DecisionEvent["event_type"], number> = {
  OVERTURNED: 6,
  PREMISE_UPDATED: 5,
  ROLLED_BACK: 4,
  STATUS_TRANSITIONED: 3,
  COMMITTED_NEW: 2,
  REOPENED_BY_TRIGGER: 2,
  EVIDENCE_LOGGED: 1,
  CONTENT_REFINED: 1,
};

const MAX_OTHER_ITEMS = 5;

/**
 * Deterministic 2-part Watermark Re-entry computation (0 LLM tokens).
 * Section 1: Overturns (especially overturning YOUR rules) + Co-sign requests.
 * Section 2: Partner commits since `last_seen_trunk_version` (ranked by consequence, never silent truncation).
 */
export function computeReEntryDelta(params: {
  currentUserId: string;
  currentTrunkVersion: number;
  member: ProjectMember;
  membersById: Map<string, ProjectMember>;
  eventsSinceWatermark: DecisionEvent[];
  openProposals: DecisionProposal[];
}): ReEntryDelta {
  const {
    currentUserId,
    currentTrunkVersion,
    member,
    membersById,
    eventsSinceWatermark,
    openProposals,
  } = params;

  const partnerEvents = eventsSinceWatermark.filter(
    (ev) => ev.trunk_version > member.last_seen_trunk_version
  );

  const overturns: ReEntryOverturnItem[] = [];
  const rawOthers: Array<{
    event: DecisionEvent;
    short_id: string | null;
    actor_name: string;
  }> = [];

  for (const ev of partnerEvents) {
    const actorName =
      membersById.get(ev.actor_user_id)?.display_name || "Teammate";
    const afterShortId =
      typeof ev.after_state?.short_id === "string"
        ? ev.after_state.short_id
        : null;
    const afterTitle =
      typeof ev.after_state?.title === "string"
        ? ev.after_state.title
        : ev.entity_type === "premise"
          ? "Core Premise"
          : ev.change_summary;
    const beforeTitle =
      typeof ev.before_state?.title === "string"
        ? ev.before_state.title
        : typeof ev.before_state?.core_premise === "string"
          ? ev.before_state.core_premise
          : null;

    if (ev.is_overturn || ev.event_type === "OVERTURNED" || ev.event_type === "PREMISE_UPDATED") {
      overturns.push({
        event_id: ev.id,
        trunk_version: ev.trunk_version,
        node_id: ev.node_id,
        short_id: afterShortId,
        title: afterTitle,
        old_title: beforeTitle,
        change_summary: ev.change_summary,
        actor_user_id: ev.actor_user_id,
        actor_name: actorName,
        overturned_your_rule: ev.overturned_user_id === currentUserId,
        created_at: ev.created_at,
      });
    } else {
      rawOthers.push({ event: ev, short_id: afterShortId, actor_name: actorName });
    }
  }

  overturns.sort((a, b) => {
    if (a.overturned_your_rule !== b.overturned_your_rule) {
      return a.overturned_your_rule ? -1 : 1;
    }
    return b.trunk_version - a.trunk_version;
  });

  rawOthers.sort((a, b) => {
    const rankDiff =
      (EVENT_CONSEQUENCE_RANK[b.event.event_type] ?? 0) -
      (EVENT_CONSEQUENCE_RANK[a.event.event_type] ?? 0);
    if (rankDiff !== 0) return rankDiff;
    return b.event.trunk_version - a.event.trunk_version;
  });

  const awaitingCosign = openProposals.filter(
    (p) => p.review_status === "awaiting_cosign"
  );

  const visibleOthers = rawOthers.slice(0, MAX_OTHER_ITEMS).map((item) => ({
    event_id: item.event.id,
    trunk_version: item.event.trunk_version,
    event_type: item.event.event_type,
    short_id: item.short_id,
    change_summary: item.event.change_summary,
    actor_name: item.actor_name,
    created_at: item.event.created_at,
  }));

  const truncatedOtherCount = Math.max(0, rawOthers.length - MAX_OTHER_ITEMS);

  const shouldShow =
    overturns.length > 0 ||
    awaitingCosign.length > 0 ||
    visibleOthers.length > 0;

  return {
    should_show: shouldShow,
    from_version: member.last_seen_trunk_version,
    to_version: currentTrunkVersion,
    overturns,
    awaiting_cosign: awaitingCosign,
    pending_proposals_count: openProposals.length,
    other_changes: visibleOthers,
    truncated_other_count: truncatedOtherCount,
  };
}

/**
 * Watermark advances ONLY on explicit human ack (`zeno ack` or closing Web overlay).
 * Printing in terminal `SessionStart` MUST NEVER advance `last_seen_trunk_version`.
 */
export type WatermarkTrigger =
  | "terminal_print"
  | "panel_opened"
  | "cli_ack"
  | "overlay_dismissed";

export function shouldAdvanceWatermark(trigger: WatermarkTrigger): boolean {
  return trigger === "cli_ack" || trigger === "overlay_dismissed";
}
