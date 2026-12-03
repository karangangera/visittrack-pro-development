export type TeamRoleKey = 'FIELD_REP' | 'SENIOR_REP' | 'SUPERVISOR' | 'ACCOUNTANT' | 'CA' | 'CUSTOM'

export function normalizeTeamRole(raw: string | null | undefined, fallback: TeamRoleKey = 'FIELD_REP'): TeamRoleKey {
  if (
    raw === 'FIELD_REP' ||
    raw === 'SENIOR_REP' ||
    raw === 'SUPERVISOR' ||
    raw === 'ACCOUNTANT' ||
    raw === 'CA' ||
    raw === 'CUSTOM'
  ) {
    return raw
  }
  return fallback
}

export const DEFAULT_NEW_MEMBER_PAGES = ['upgrade', 'billing', 'usage', 'team'] as const

export const TEAM_PAGE_DEFS = [
  { key: 'dashboard', href: '/', label: 'Dashboard', icon: 'space_dashboard', module: 'Core Operations', defaultNewMember: false },
  { key: 'companies', href: '/companies', label: 'Companies Directory', icon: 'domain', module: 'Companies', defaultNewMember: false },
  { key: 'reports', href: '/reports', label: 'Visit Reports', icon: 'bar_chart', module: 'Reports & Analytics', defaultNewMember: false },
  { key: 'convert', href: '/convert', label: 'Convert to Excel', icon: 'table_view', module: 'Documents & Excel', defaultNewMember: false },
  { key: 'follow_ups', href: '/follow-ups', label: 'Follow-ups & Reminders', icon: 'event_note', module: 'CRM & Tasks', defaultNewMember: false },
  { key: 'performance', href: '/performance', label: 'Performance Analytics', icon: 'trending_up', module: 'Reports & Analytics', defaultNewMember: false },
  { key: 'upgrade', href: '/upgrade', label: 'Upgrade Plans', icon: 'workspace_premium', module: 'Account & Workspace', defaultNewMember: true },
  { key: 'billing', href: '/billing', label: 'Billing & Invoices', icon: 'receipt_long', module: 'Account & Workspace', defaultNewMember: true },
  { key: 'usage', href: '/usage', label: 'Usage & Quotas', icon: 'data_usage', module: 'Account & Workspace', defaultNewMember: true },
  { key: 'team', href: '/team', label: 'Team Management', icon: 'groups', module: 'Account & Workspace', defaultNewMember: true },
  { key: 'support', href: '/support', label: 'Help & Support', icon: 'help', module: 'Support & Settings', defaultNewMember: false },
  { key: 'settings', href: '/settings', label: 'Settings & Preferences', icon: 'settings', module: 'Support & Settings', defaultNewMember: false },
] as const

export type TeamPageKey = (typeof TEAM_PAGE_DEFS)[number]['key']

export const TEAM_ACTION_DEFS = [
  // Companies
  { key: 'companies.view', module: 'Companies', actionType: 'View', label: 'View shared workspace companies', sensitive: false },
  { key: 'companies.create', module: 'Companies', actionType: 'Create', label: 'Add companies to shared workspace', sensitive: false },
  { key: 'companies.update', module: 'Companies', actionType: 'Update', label: 'Edit or archive shared companies', sensitive: false },
  { key: 'companies.delete', module: 'Companies', actionType: 'Delete', label: 'Delete / hide shared companies', sensitive: true },
  { key: 'companies.export', module: 'Companies', actionType: 'Export', label: 'Download company & backup Excel', sensitive: false },

  // Visits
  { key: 'visits.view', module: 'Field Visits', actionType: 'View', label: 'View visit logs & photo details', sensitive: false },
  { key: 'visits.create', module: 'Field Visits', actionType: 'Create', label: 'Punch in, take break & punch out', sensitive: false },
  { key: 'visits.update', module: 'Field Visits', actionType: 'Update', label: 'Add detailed notes & proof photos', sensitive: false },
  { key: 'visits.delete', module: 'Field Visits', actionType: 'Delete', label: 'Delete visit entries', sensitive: true },
  { key: 'visits.approve', module: 'Field Visits', actionType: 'Approve', label: 'Approve / Reject team field visits', sensitive: true },

  // Reports
  { key: 'reports.view_own', module: 'Reports', actionType: 'View', label: 'View own visit reports', sensitive: false },
  { key: 'reports.view_team', module: 'Reports', actionType: 'Team View', label: 'View & filter all team members’ visits', sensitive: true },
  { key: 'reports.export', module: 'Reports', actionType: 'Export', label: 'Export reports to Excel (.xlsx)', sensitive: false },

  // Follow-ups
  { key: 'followups.view', module: 'Follow-ups', actionType: 'View', label: 'View company follow-ups', sensitive: false },
  { key: 'followups.create', module: 'Follow-ups', actionType: 'Create', label: 'Schedule follow-up reminders', sensitive: false },
  { key: 'followups.update', module: 'Follow-ups', actionType: 'Update', label: 'Mark follow-ups complete or reopen', sensitive: false },
  { key: 'followups.delete', module: 'Follow-ups', actionType: 'Delete', label: 'Delete follow-up reminders', sensitive: false },

  // Convert to Excel
  { key: 'convert.use', module: 'Convert to Excel', actionType: 'Create', label: 'Upload PDF / image for conversion', sensitive: false },
  { key: 'convert.download', module: 'Convert to Excel', actionType: 'Export', label: 'Download converted .xlsx workbooks', sensitive: false },

  // Team
  { key: 'team.view', module: 'Team', actionType: 'View', label: 'View team members & live activity', sensitive: false },
  { key: 'team.invite', module: 'Team', actionType: 'Create', label: 'Invite new team members', sensitive: true },
  { key: 'team.manage_permissions', module: 'Team', actionType: 'Approve', label: 'Modify team roles & permissions', sensitive: true },
  { key: 'team.remove', module: 'Team', actionType: 'Delete', label: 'Remove members from team', sensitive: true },

  // Account & Workspace
  { key: 'upgrade.view', module: 'Account & Settings', actionType: 'View', label: 'View plan comparison & upgrade options', sensitive: false },
  { key: 'billing.view', module: 'Account & Settings', actionType: 'View', label: 'View billing history & invoices', sensitive: false },
  { key: 'usage.view', module: 'Account & Settings', actionType: 'View', label: 'View usage & quota counters', sensitive: false },
  { key: 'support.use', module: 'Account & Settings', actionType: 'Create', label: 'View FAQs & submit support tickets', sensitive: false },
  { key: 'settings.manage', module: 'Account & Settings', actionType: 'Update', label: 'Manage theme & notification settings', sensitive: false },
] as const

export type TeamActionKey = (typeof TEAM_ACTION_DEFS)[number]['key']

export type StoredTeamPermissions = {
  baseRole: Exclude<TeamRoleKey, 'CUSTOM'>
  pages: TeamPageKey[]
  actions: TeamActionKey[]
}

export type RolePresetDefinition = {
  key: Exclude<TeamRoleKey, 'CUSTOM'>
  name: string
  tagline: string
  pages: TeamPageKey[]
  actions: TeamActionKey[]
}

export const TEAM_ROLE_PRESETS: Record<Exclude<TeamRoleKey, 'CUSTOM'>, RolePresetDefinition> = {
  FIELD_REP: {
    key: 'FIELD_REP',
    name: 'Field Rep',
    tagline: 'Standard field execution with shared company viewing, punch in/out, own reports & default workspace pages.',
    pages: ['dashboard', 'companies', 'reports', 'follow_ups', 'upgrade', 'billing', 'usage', 'team', 'support'],
    actions: [
      'companies.view',
      'visits.view',
      'visits.create',
      'visits.update',
      'reports.view_own',
      'followups.view',
      'followups.create',
      'followups.update',
      'team.view',
      'upgrade.view',
      'billing.view',
      'usage.view',
      'support.use',
    ],
  },
  SENIOR_REP: {
    key: 'SENIOR_REP',
    name: 'Senior Rep',
    tagline: 'Field Rep access plus creating/editing shared companies, Excel conversion, performance insights & exports.',
    pages: [
      'dashboard',
      'companies',
      'reports',
      'convert',
      'follow_ups',
      'performance',
      'upgrade',
      'billing',
      'usage',
      'team',
      'support',
      'settings',
    ],
    actions: [
      'companies.view',
      'companies.create',
      'companies.update',
      'visits.view',
      'visits.create',
      'visits.update',
      'reports.view_own',
      'reports.export',
      'followups.view',
      'followups.create',
      'followups.update',
      'followups.delete',
      'convert.use',
      'convert.download',
      'team.view',
      'upgrade.view',
      'billing.view',
      'usage.view',
      'support.use',
      'settings.manage',
    ],
  },
  SUPERVISOR: {
    key: 'SUPERVISOR',
    name: 'Supervisor',
    tagline: 'Full operational oversight including team-wide visit reports, visit approvals, company management & exports.',
    pages: [
      'dashboard',
      'companies',
      'reports',
      'convert',
      'follow_ups',
      'performance',
      'upgrade',
      'billing',
      'usage',
      'team',
      'support',
      'settings',
    ],
    actions: [
      'companies.view',
      'companies.create',
      'companies.update',
      'companies.delete',
      'companies.export',
      'visits.view',
      'visits.create',
      'visits.update',
      'visits.delete',
      'visits.approve',
      'reports.view_own',
      'reports.view_team',
      'reports.export',
      'followups.view',
      'followups.create',
      'followups.update',
      'followups.delete',
      'convert.use',
      'convert.download',
      'team.view',
      'team.invite',
      'upgrade.view',
      'billing.view',
      'usage.view',
      'support.use',
      'settings.manage',
    ],
  },
  ACCOUNTANT: {
    key: 'ACCOUNTANT',
    name: 'Accountant',
    tagline: 'Access to billing, invoices, usage quotas, team reports, exports & Excel conversion tools.',
    pages: ['reports', 'convert', 'upgrade', 'billing', 'usage', 'team'],
    actions: [
      'reports.view_own',
      'reports.view_team',
      'reports.export',
      'convert.use',
      'convert.download',
      'team.view',
      'upgrade.view',
      'billing.view',
      'usage.view',
    ],
  },
  CA: {
    key: 'CA',
    name: 'CA',
    tagline: 'Chartered Accountant access to financial invoices, company directory, team visit audits & Excel exports.',
    pages: ['companies', 'reports', 'convert', 'performance', 'upgrade', 'billing', 'usage', 'team'],
    actions: [
      'companies.view',
      'companies.export',
      'reports.view_own',
      'reports.view_team',
      'reports.export',
      'convert.use',
      'convert.download',
      'team.view',
      'upgrade.view',
      'billing.view',
      'usage.view',
    ],
  },
}

export type PermissionMatrixRow = {
  pageKey: TeamPageKey
  label: string
  viewActions: TeamActionKey[]
  addAction?: TeamActionKey
  updateAction?: TeamActionKey
  deleteAction?: TeamActionKey
  extraActions?: { key: TeamActionKey; label: string }[]
  defaultChecked?: boolean
}

export const TEAM_PERMISSION_MATRIX_ROWS: PermissionMatrixRow[] = [
  {
    pageKey: 'dashboard',
    label: 'Dashboard',
    viewActions: ['visits.view'],
    addAction: 'visits.create',
    updateAction: 'visits.update',
    deleteAction: 'visits.delete',
  },
  {
    pageKey: 'companies',
    label: 'Companies',
    viewActions: ['companies.view'],
    addAction: 'companies.create',
    updateAction: 'companies.update',
    deleteAction: 'companies.delete',
    extraActions: [{ key: 'companies.export', label: 'Export' }],
  },
  {
    pageKey: 'reports',
    label: 'Reports',
    viewActions: ['reports.view_own'],
    updateAction: 'visits.approve',
    deleteAction: 'visits.delete',
    extraActions: [
      { key: 'reports.view_team', label: 'Team View' },
      { key: 'reports.export', label: 'Export' },
    ],
  },
  {
    pageKey: 'convert',
    label: 'Convert to Excel',
    viewActions: [],
    addAction: 'convert.use',
    extraActions: [{ key: 'convert.download', label: 'Download' }],
  },
  {
    pageKey: 'follow_ups',
    label: 'Follow-ups',
    viewActions: ['followups.view'],
    addAction: 'followups.create',
    updateAction: 'followups.update',
    deleteAction: 'followups.delete',
  },
  {
    pageKey: 'performance',
    label: 'Performance',
    viewActions: [],
  },
  {
    pageKey: 'upgrade',
    label: 'Upgrade Plans',
    viewActions: ['upgrade.view'],
    defaultChecked: true,
  },
  {
    pageKey: 'billing',
    label: 'Billing & Invoices',
    viewActions: ['billing.view'],
    defaultChecked: true,
  },
  {
    pageKey: 'usage',
    label: 'Usage & Quotas',
    viewActions: ['usage.view'],
    defaultChecked: true,
  },
  {
    pageKey: 'team',
    label: 'Team',
    viewActions: ['team.view'],
    addAction: 'team.invite',
    updateAction: 'team.manage_permissions',
    deleteAction: 'team.remove',
    defaultChecked: true,
  },
  {
    pageKey: 'support',
    label: 'Help & Support',
    viewActions: [],
    addAction: 'support.use',
  },
  {
    pageKey: 'settings',
    label: 'Settings',
    viewActions: [],
    updateAction: 'settings.manage',
  },
]

const VALID_PAGE_SET = new Set<string>(TEAM_PAGE_DEFS.map((p) => p.key))
const VALID_ACTION_SET = new Set<string>(TEAM_ACTION_DEFS.map((a) => a.key))

export function getAllPageKeys(): TeamPageKey[] {
  return TEAM_PAGE_DEFS.map((p) => p.key)
}

export function getAllActionKeys(): TeamActionKey[] {
  return TEAM_ACTION_DEFS.map((a) => a.key)
}

export function buildPresetPermissions(role: Exclude<TeamRoleKey, 'CUSTOM'> = 'FIELD_REP'): StoredTeamPermissions {
  const preset = TEAM_ROLE_PRESETS[role] ?? TEAM_ROLE_PRESETS.FIELD_REP
  return {
    baseRole: preset.key,
    pages: [...preset.pages],
    actions: [...preset.actions],
  }
}

export function buildInitialNewMemberPermissions(
  role: 'DEFAULT_ONLY' | Exclude<TeamRoleKey, 'CUSTOM'> = 'DEFAULT_ONLY',
): StoredTeamPermissions {
  if (role === 'DEFAULT_ONLY') {
    return {
      baseRole: 'FIELD_REP',
      pages: [...DEFAULT_NEW_MEMBER_PAGES],
      actions: ['upgrade.view', 'billing.view', 'usage.view', 'team.view'],
    }
  }
  const preset = buildPresetPermissions(role)
  const pageSet = new Set<TeamPageKey>(preset.pages)
  const actionSet = new Set<TeamActionKey>(preset.actions)
  for (const dp of DEFAULT_NEW_MEMBER_PAGES) pageSet.add(dp)
  actionSet.add('upgrade.view')
  actionSet.add('billing.view')
  actionSet.add('usage.view')
  actionSet.add('team.view')
  return {
    baseRole: preset.baseRole,
    pages: Array.from(pageSet),
    actions: Array.from(actionSet),
  }
}

export function parseTeamPermissions(rawJson: string | null | undefined, teamRoleRaw?: string | null): StoredTeamPermissions {
  const norm = normalizeTeamRole(teamRoleRaw, 'FIELD_REP')
  const fallbackBase: Exclude<TeamRoleKey, 'CUSTOM'> = norm === 'CUSTOM' ? 'FIELD_REP' : norm
  if (!rawJson) {
    return norm === 'CUSTOM' ? buildInitialNewMemberPermissions('DEFAULT_ONLY') : buildInitialNewMemberPermissions(fallbackBase)
  }
  try {
    const parsed = JSON.parse(rawJson) as {
      baseRole?: string
      pages?: unknown[]
      actions?: unknown[]
    }
    const parsedBase = normalizeTeamRole(parsed.baseRole, fallbackBase)
    const baseRole: Exclude<TeamRoleKey, 'CUSTOM'> = parsedBase === 'CUSTOM' ? fallbackBase : parsedBase
    const pages = Array.isArray(parsed.pages)
      ? Array.from(new Set(parsed.pages.filter((x): x is TeamPageKey => typeof x === 'string' && VALID_PAGE_SET.has(x))))
      : [...TEAM_ROLE_PRESETS[baseRole].pages]
    const actions = Array.isArray(parsed.actions)
      ? Array.from(new Set(parsed.actions.filter((x): x is TeamActionKey => typeof x === 'string' && VALID_ACTION_SET.has(x))))
      : [...TEAM_ROLE_PRESETS[baseRole].actions]
    return { baseRole, pages, actions }
  } catch {
    return buildInitialNewMemberPermissions(fallbackBase)
  }
}

export function countCustomizations(perms: StoredTeamPermissions): {
  isCustomized: boolean
  addedPages: TeamPageKey[]
  removedPages: TeamPageKey[]
  addedActions: TeamActionKey[]
  removedActions: TeamActionKey[]
} {
  const base = TEAM_ROLE_PRESETS[perms.baseRole] ?? TEAM_ROLE_PRESETS.FIELD_REP
  const basePages = new Set(base.pages)
  const curPages = new Set(perms.pages)
  const baseActions = new Set(base.actions)
  const curActions = new Set(perms.actions)

  const addedPages = perms.pages.filter((p) => !basePages.has(p))
  const removedPages = base.pages.filter((p) => !curPages.has(p))
  const addedActions = perms.actions.filter((a) => !baseActions.has(a))
  const removedActions = base.actions.filter((a) => !curActions.has(a))

  return {
    isCustomized: addedPages.length > 0 || removedPages.length > 0 || addedActions.length > 0 || removedActions.length > 0,
    addedPages,
    removedPages,
    addedActions,
    removedActions,
  }
}

export function mapHrefToPageKey(href: string): TeamPageKey | null {
  const cleanPath = href.split('?')[0].split('#')[0]
  const found = TEAM_PAGE_DEFS.find((p) => p.href === cleanPath)
  return found?.key ?? null
}
