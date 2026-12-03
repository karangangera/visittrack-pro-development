export const ADMIN_PERMISSIONS = [
  { key: 'dashboard.view', label: 'View Admin Dashboard' },
  { key: 'users.view', label: 'View Users & Deleted Accounts' },
  { key: 'users.manage', label: 'Manage Users (Status, Passwords, Plan, Impersonate)' },
  { key: 'companies.deleted.view', label: 'View Deleted / Inactive Companies' },
  { key: 'subscriptions.extend', label: 'Extend Trial / Grant Free Period' },
  { key: 'plans.manage', label: 'Manage Plans, Features & Trial Settings' },
  { key: 'coupons.manage', label: 'Manage Coupons' },
  { key: 'payments.view', label: 'View Payments, Invoices & Refunds' },
  { key: 'usage.view', label: 'View Usage, Limits & Excel Monitor' },
  { key: 'reports.view', label: 'View Admin Reports & Export' },
  { key: 'announcements.manage', label: 'Broadcast Announcements & Edit Email Templates' },
  { key: 'support.manage', label: 'Manage Support Inbox' },
  { key: 'audit.view', label: 'View Audit Log & System Health' },
  { key: 'settings.manage', label: 'Manage Platform Settings' },
  { key: 'subadmins.manage', label: 'Manage Sub-Admins & Permissions' },
] as const

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number]['key']
