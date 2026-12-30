export type Lang = "en" | "zh";

export const LANG_COOKIE = "zeno_lang";

export function normalizeLang(value: string | null | undefined): Lang {
  return value?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export function detectLangFromAcceptHeader(header: string | null | undefined): Lang {
  const accept = (header ?? "").toLowerCase();
  const zhIdx = accept.indexOf("zh");
  const enIdx = accept.indexOf("en");
  if (zhIdx >= 0 && (enIdx < 0 || zhIdx < enIdx)) {
    return "zh";
  }
  return "en";
}

export interface CopyDictionary {
  langLabel: string;
  switchLangLabel: string;
  brandTagline: string;
  nav: {
    demo: string;
    newBoard: string;
    github: string;
    invite: string;
    copied: string;
    syncAi: string;
    history: string;
    searchPlaceholder: string;
    switchBoard: string;
    liveSynced: string;
    syncing: string;
    offline: string;
  };
  landing: {
    eyebrow: string;
    heroTitle: string;
    heroSubtitle: string;
    boardNamePlaceholder: string;
    yourNamePlaceholder: string;
    createCta: string;
    creatingCta: string;
    openDemoCta: string;
    sandboxBoardTitle: string;
    sandboxBoardHint: string;
    sandboxMdTitle: string;
    sandboxReset: string;
    sandboxCopyMd: string;
    step1Num: string;
    step1Title: string;
    step1Desc: string;
    step2Num: string;
    step2Title: string;
    step2Desc: string;
    step3Num: string;
    step3Title: string;
    step3Desc: string;
    footerLicense: string;
  };
  status: {
    open: string;
    openSub: string;
    decided: string;
    decidedSub: string;
    killed: string;
    killedSub: string;
    ruledOutStamp: string;
  };
  category: {
    none: string;
    product: string;
    tech: string;
    gtm: string;
  };
  board: {
    northStarPlaceholder: string;
    quickCapturePlaceholder: string;
    addButton: string;
    addingButton: string;
    bulkDetected: (count: number) => string;
    bulkAddAll: (count: number) => string;
    bulkKeepSingle: string;
    conflictBannerPrefix: string;
    emptyOpen: string;
    emptyDecided: string;
    emptyKilled: string;
    agree: string;
    concern: string;
    lockDecided: string;
    markNotDoing: string;
    reopen: string;
    revisitOnlyIf: string;
    viaAi: string;
    demoBannerPrefix: string;
    demoPreviewAs: string;
    demoCreateOwn: string;
    privateLockedTitle: string;
    privateLockedBody: string;
    privateLockedHint: string;
    goHome: string;
    updatedByTeammate: string;
  };
  inspector: {
    titleLabel: string;
    statusLabel: string;
    categoryLabel: string;
    rationaleLabel: string;
    rationalePlaceholder: string;
    revisitLabel: string;
    revisitPlaceholder: string;
    save: string;
    saving: string;
    saved: string;
    archive: string;
    archivedToast: string;
    undo: string;
    teamStance: string;
    noVotesYet: string;
    commentsTitle: string;
    commentPlaceholder: string;
    postComment: string;
    noCommentsYet: string;
    cardHistory: string;
    revert: string;
    revertedToast: string;
    close: string;
  };
  history: {
    title: string;
    subtitle: string;
    empty: string;
    revertAction: string;
    archivedSection: string;
    restoreAction: string;
  };
  syncModal: {
    title: string;
    subtitle: string;
    tabMarkdown: string;
    tabCurl: string;
    tabMcp: string;
    copyMarkdown: string;
    copyCommand: string;
    copyConfig: string;
    markdownHint: string;
    curlHint: string;
    mcpHint: string;
  };
  join: {
    eyebrow: string;
    membersCount: (count: number) => string;
    decisionsCount: (count: number) => string;
    nameLabel: string;
    namePlaceholder: string;
    joinCta: string;
    joiningCta: string;
    invalidTitle: string;
    invalidBody: string;
  };
  identityModal: {
    title: string;
    subtitle: string;
    nameLabel: string;
    save: string;
  };
  newBoardModal: {
    title: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    northStarLabel: string;
    northStarPlaceholder: string;
    yourNameLabel: string;
    yourNamePlaceholder: string;
    create: string;
    creating: string;
  };
  errors: {
    generic: string;
    network: string;
    forbidden: string;
    notFound: string;
    copyFailed: string;
  };
}

export const COPY: Record<Lang, CopyDictionary> = {
  en: {
    langLabel: "EN",
    switchLangLabel: "中文",
    brandTagline: "The Live Team Decision Board",
    nav: {
      demo: "Live Demo",
      newBoard: "+ New Board",
      github: "GitHub",
      invite: "Invite",
      copied: "Copied",
      syncAi: "Sync to AI",
      history: "History",
      searchPlaceholder: "Search decisions…",
      switchBoard: "Switch board",
      liveSynced: "Live",
      syncing: "Syncing",
      offline: "Offline",
    },
    landing: {
      eyebrow: "LIVE DECISION BOARD · HUMANS + AI AGENTS",
      heroTitle: "Stop re-debating what your team already decided.",
      heroSubtitle:
        "One calm board for Deciding, Decided, and Not Doing. Align teammates with a link, and stream the exact same rules to Claude Code and Cursor.",
      boardNamePlaceholder: "Project name (e.g. Acme Launch)",
      yourNamePlaceholder: "Your name",
      createCta: "Create Live Board →",
      creatingCta: "Creating…",
      openDemoCta: "Try Live Demo",
      sandboxBoardTitle: "Team Board — try clicking",
      sandboxBoardHint: "Vote, lock, or rule out a call",
      sandboxMdTitle: "Live DECISIONS.md for Claude & Cursor",
      sandboxReset: "Reset",
      sandboxCopyMd: "Copy Markdown",
      step1Num: "01",
      step1Title: "Write in 2 seconds",
      step1Desc: "Capture a decision or paste bullet notes straight from Slack or WeChat.",
      step2Num: "02",
      step2Title: "Align by invite link",
      step2Desc: "Teammates vote Agree or Concern live—no account friction, no F5 reloads.",
      step3Num: "03",
      step3Title: "Sync to Claude & Cursor",
      step3Desc: "Pull live DECISIONS.md via URL or connect the 2-tool MCP in 10 seconds.",
      footerLicense: "Zeno · Open Source (AGPL-3.0)",
    },
    status: {
      open: "Deciding",
      openSub: "Open calls waiting on alignment",
      decided: "Decided",
      decidedSub: "Locked source of truth",
      killed: "Not Doing",
      killedSub: "Ruled out guardrails",
      ruledOutStamp: "RULED OUT",
    },
    category: {
      none: "General",
      product: "Product",
      tech: "Tech",
      gtm: "GTM",
    },
    board: {
      northStarPlaceholder: "Add a 1-line north star for this board…",
      quickCapturePlaceholder: "Capture a decision, or paste multiple lines…",
      addButton: "Add",
      addingButton: "Adding…",
      bulkDetected: (n) => `${n} lines detected`,
      bulkAddAll: (n) => `Add as ${n} decisions`,
      bulkKeepSingle: "Keep as 1",
      conflictBannerPrefix: "Possible clash with existing rule",
      emptyOpen: "Everything is aligned — no open calls right now.",
      emptyDecided: "No locked decisions yet. Add one above or lock an open call.",
      emptyKilled: "No ruled-out items yet. Record what you are explicitly not building.",
      agree: "Agree",
      concern: "Concern",
      lockDecided: "Lock Decided",
      markNotDoing: "Not Doing",
      reopen: "Move to Deciding",
      revisitOnlyIf: "Revisit only if",
      viaAi: "via AI",
      demoBannerPrefix: "Interactive Demo Sandbox",
      demoPreviewAs: "Preview as:",
      demoCreateOwn: "Create your own board →",
      privateLockedTitle: "This board is invite-only",
      privateLockedBody:
        "You need an invite link from a board teammate to view or edit decisions here.",
      privateLockedHint: "Ask your teammate to click Invite and share their /join link.",
      goHome: "Back to Zeno",
      updatedByTeammate: "Board updated live",
    },
    inspector: {
      titleLabel: "Decision",
      statusLabel: "Status",
      categoryLabel: "Area",
      rationaleLabel: "Why (rationale)",
      rationalePlaceholder: "One or two sentences explaining the trade-off…",
      revisitLabel: "Revisit only if",
      revisitPlaceholder: "What concrete signal would change our mind?",
      save: "Save changes",
      saving: "Saving…",
      saved: "Saved",
      archive: "Archive",
      archivedToast: "Decision archived",
      undo: "Undo",
      teamStance: "Team consensus",
      noVotesYet: "No votes yet — weigh in below.",
      commentsTitle: "Discussion",
      commentPlaceholder: "Add context or a trade-off…",
      postComment: "Post",
      noCommentsYet: "No comments yet.",
      cardHistory: "Change log",
      revert: "Revert",
      revertedToast: "Reverted change",
      close: "Close",
    },
    history: {
      title: "Board History",
      subtitle: "Recent changes with 1-click revert",
      empty: "No recorded activity yet.",
      revertAction: "Revert",
      archivedSection: "Archived decisions",
      restoreAction: "Restore",
    },
    syncModal: {
      title: "Sync to AI Agents",
      subtitle: "Keep Claude Code, Cursor, and teammates on the exact same rules.",
      tabMarkdown: "DECISIONS.md",
      tabCurl: "CLAUDE.md / curl",
      tabMcp: "MCP Server",
      copyMarkdown: "Copy DECISIONS.md",
      copyCommand: "Copy snippet",
      copyConfig: "Copy MCP JSON",
      markdownHint: "Paste anywhere or pipe directly into your repo.",
      curlHint: "Add this 1-line pull command to your CLAUDE.md or .cursorrules (supports ETag 304).",
      mcpHint: "Connect any MCP client with 2 lean tools: get_decisions and propose_decision.",
    },
    join: {
      eyebrow: "TEAM INVITE",
      membersCount: (n) => `${n} ${n === 1 ? "teammate" : "teammates"}`,
      decisionsCount: (n) => `${n} ${n === 1 ? "decision" : "decisions"}`,
      nameLabel: "Your name",
      namePlaceholder: "e.g. Alex · Eng",
      joinCta: "Join & Collaborate →",
      joiningCta: "Joining…",
      invalidTitle: "Invite link not found",
      invalidBody: "This invite code does not match an active board. Double-check the link with your teammate.",
    },
    identityModal: {
      title: "Your display name",
      subtitle: "Shown next to your votes, comments, and decisions.",
      nameLabel: "Display name",
      save: "Update name",
    },
    newBoardModal: {
      title: "Create a live board",
      subtitle: "Ready in 2 seconds — share the invite link with your team right after.",
      nameLabel: "Project or team name",
      namePlaceholder: "e.g. Northstar · Q2 Roadmap",
      northStarLabel: "North star (optional)",
      northStarPlaceholder: "What is the 1-line goal guiding every trade-off?",
      yourNameLabel: "Your name",
      yourNamePlaceholder: "e.g. Lin · Product",
      create: "Create Board →",
      creating: "Creating…",
    },
    errors: {
      generic: "Something went wrong. Please try again.",
      network: "Network error — check your connection and retry.",
      forbidden: "You don't have access to modify this board.",
      notFound: "We couldn't find that board or decision.",
      copyFailed: "Clipboard blocked by browser — copy manually from the text box.",
    },
  },
  zh: {
    langLabel: "中文",
    switchLangLabel: "EN",
    brandTagline: "实时团队决策看板",
    nav: {
      demo: "在线演示",
      newBoard: "+ 新建看板",
      github: "GitHub",
      invite: "邀请协作者",
      copied: "已复制",
      syncAi: "同步给 AI",
      history: "变更记录",
      searchPlaceholder: "搜索决策…",
      switchBoard: "切换看板",
      liveSynced: "实时同步",
      syncing: "同步中",
      offline: "已离线",
    },
    landing: {
      eyebrow: "实时团队决策看板 · 人类团队 + AI 编码助手",
      heroTitle: "别再反复推翻团队已经拍板的事。",
      heroSubtitle:
        "用一张清晰看板管住「讨论中 / 已拍板 / 明确不做」。发一条链接即可实时对齐队友，并把同一份规则同步给 Claude Code 与 Cursor。",
      boardNamePlaceholder: "项目名（例如：北极星 · Q2 发布）",
      yourNamePlaceholder: "你的名字",
      createCta: "创建实时看板 →",
      creatingCta: "创建中…",
      openDemoCta: "体验在线演示",
      sandboxBoardTitle: "团队决策看板 — 点点看",
      sandboxBoardHint: "投票、拍板或标记不做",
      sandboxMdTitle: "同步给 Claude / Cursor 的实时 DECISIONS.md",
      sandboxReset: "重置",
      sandboxCopyMd: "复制 Markdown",
      step1Num: "01",
      step1Title: "2 秒写下决策",
      step1Desc: "直接输入一行，或把微信 / Slack 讨论要点批量粘贴拆条。",
      step2Num: "02",
      step2Title: "一条链接实时对齐",
      step2Desc: "队友打开即可点「赞同 / 有顾虑」，免注册门槛，无需手动刷新。",
      step3Num: "03",
      step3Title: "同步给 Claude & Cursor",
      step3Desc: "通过实时 DECISIONS.md 链接或 2 工具 MCP，10 秒接入 AI 编程流。",
      footerLicense: "Zeno · 开源项目 (AGPL-3.0)",
    },
    status: {
      open: "讨论中",
      openSub: "待团队拍板的开放议题",
      decided: "已拍板",
      decidedSub: "全员与 AI 共同遵守的结论",
      killed: "明确不做",
      killedSub: "防反复横跳的禁区红线",
      ruledOutStamp: "已否决",
    },
    category: {
      none: "通用",
      product: "产品",
      tech: "技术",
      gtm: "增长",
    },
    board: {
      northStarPlaceholder: "写一句北极星目标，统一所有取舍标准…",
      quickCapturePlaceholder: "写一条新决策，或粘贴多行讨论记录…",
      addButton: "添加",
      addingButton: "添加中…",
      bulkDetected: (n) => `检测到 ${n} 行内容`,
      bulkAddAll: (n) => `拆分为 ${n} 条决策`,
      bulkKeepSingle: "合并为 1 条",
      conflictBannerPrefix: "可能与已有规则冲突",
      emptyOpen: "目前没有待拍板议题，团队已完全对齐。",
      emptyDecided: "还没有已拍板结论。在上方新增，或将讨论中议题锁定为已拍板。",
      emptyKilled: "还没有「明确不做」项。记下你们主动放弃的方向，防止反复讨论。",
      agree: "赞同",
      concern: "有顾虑",
      lockDecided: "锁定拍板",
      markNotDoing: "标为不做",
      reopen: "移回讨论中",
      revisitOnlyIf: "仅当满足以下条件再重议",
      viaAi: "AI 提议",
      demoBannerPrefix: "交互式体验沙盒",
      demoPreviewAs: "切换体验身份：",
      demoCreateOwn: "创建你自己的看板 →",
      privateLockedTitle: "此看板仅限受邀成员访问",
      privateLockedBody: "需要看板成员分享的邀请链接，加入后才能查看或编辑决策。",
      privateLockedHint: "请让队友点击右上角「邀请协作者」并发送 /join 链接。",
      goHome: "返回 Zeno 首页",
      updatedByTeammate: "看板已实时更新",
    },
    inspector: {
      titleLabel: "决策内容",
      statusLabel: "状态",
      categoryLabel: "分类",
      rationaleLabel: "原因 / 取舍说明",
      rationalePlaceholder: "用一两句话记下为什么这么选…",
      revisitLabel: "重议条件（触发器）",
      revisitPlaceholder: "出现什么明确信号时，才值得推翻重议？",
      save: "保存修改",
      saving: "保存中…",
      saved: "已保存",
      archive: "归档",
      archivedToast: "已归档该决策",
      undo: "撤销",
      teamStance: "团队表态",
      noVotesYet: "还没有人表态 — 点击下方按钮快速投票。",
      commentsTitle: "讨论留言",
      commentPlaceholder: "补充背景、数据或顾虑…",
      postComment: "发送",
      noCommentsYet: "暂无留言。",
      cardHistory: "修改记录",
      revert: "回滚",
      revertedToast: "已回滚修改",
      close: "关闭",
    },
    history: {
      title: "变更记录",
      subtitle: "支持一键回滚最近修改",
      empty: "暂时还没有变更记录。",
      revertAction: "回滚",
      archivedSection: "已归档决策",
      restoreAction: "恢复",
    },
    syncModal: {
      title: "同步给 AI 助手",
      subtitle: "让 Claude Code、Cursor 与团队遵守完全一致的最新决策。",
      tabMarkdown: "DECISIONS.md",
      tabCurl: "CLAUDE.md / curl",
      tabMcp: "MCP 接入",
      copyMarkdown: "复制 DECISIONS.md",
      copyCommand: "复制命令",
      copyConfig: "复制 MCP 配置",
      markdownHint: "可直接粘贴到项目文档或 AI 对话中。",
      curlHint: "把这行拉取命令写进 CLAUDE.md 或 .cursorrules（支持 ETag 304 缓存）。",
      mcpHint: "提供 2 个精简 MCP 工具：get_decisions（读取决策）与 propose_decision（提交待拍板建议）。",
    },
    join: {
      eyebrow: "团队邀请",
      membersCount: (n) => `${n} 位协作者`,
      decisionsCount: (n) => `${n} 条决策`,
      nameLabel: "你的显示名称",
      namePlaceholder: "例如：阿明 · 研发",
      joinCta: "加入并协作 →",
      joiningCta: "加入中…",
      invalidTitle: "邀请链接无效",
      invalidBody: "该邀请码未匹配到有效看板，请向队友确认完整链接。",
    },
    identityModal: {
      title: "修改你的显示名称",
      subtitle: "会显示在你的投票、留言和新建决策旁。",
      nameLabel: "显示名称",
      save: "保存名称",
    },
    newBoardModal: {
      title: "新建实时决策看板",
      subtitle: "2 秒完成创建，马上复制邀请链接拉队友一起对齐。",
      nameLabel: "项目或团队名称",
      namePlaceholder: "例如：北极星 · Q2 路线图",
      northStarLabel: "北极星目标（可选）",
      northStarPlaceholder: "一句话概括本阶段最重要的目标",
      yourNameLabel: "你的名字",
      yourNamePlaceholder: "例如：Lin · 产品",
      create: "创建看板 →",
      creating: "创建中…",
    },
    errors: {
      generic: "操作失败，请稍后重试。",
      network: "网络异常，请检查连接后重试。",
      forbidden: "你暂无权限修改此看板。",
      notFound: "未找到对应的看板或决策。",
      copyFailed: "浏览器限制了剪贴板权限，请手动全选复制。",
    },
  },
};

export function getCopy(lang: Lang): CopyDictionary {
  return COPY[lang];
}
