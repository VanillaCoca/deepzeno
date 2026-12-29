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
  authMode: "oauth_bearer" | "api_key" | "demo";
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
  reEntry: ReEntryDelta | null;
  decisionsMarkdown: string;
  entitlements: EffectiveEntitlements;
}

export interface AwakenedBannerState {
  evidenceText: string;
  matches: TriggeredDeferredMatch[];
}
