import type {
  DecisionEvent,
  DecisionNode,
  DecisionProposal,
  EffectiveEntitlements,
  Project,
  ProjectMember,
  ReEntryDelta,
  Subscription,
  TriggeredDeferredMatch,
} from "@zeno/core/browser";

export interface ClientActor {
  userId: string;
  displayName: string;
  authMode: "oauth_bearer" | "api_key" | "session" | "demo";
}

export interface ClientProjectSummary {
  id: string;
  slug: string;
  name: string;
  trunk_version: number;
  invite_code: string | null;
}

export interface ClientProjectPayload {
  project: Project;
  members: ProjectMember[];
  nodes: DecisionNode[];
  openProposals: DecisionProposal[];
  recentEvents: DecisionEvent[];
  subscription: Subscription;
  spentUsdThisPeriod: number;
  activeActor: ClientActor;
  isMember: boolean;
  projects: ClientProjectSummary[];
  reEntry: ReEntryDelta | null;
  decisionsMarkdown: string;
  entitlements: EffectiveEntitlements;
}

export interface AwakenedBannerState {
  evidenceText: string;
  matches: TriggeredDeferredMatch[];
}
