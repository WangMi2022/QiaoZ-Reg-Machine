import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  Bot,
  Building2,
  CircleHelp,
  CreditCard,
  FolderOpen,
  Gauge,
  History,
  KeyRound,
  LayoutDashboard,
  MailCheck,
  MailPlus,
  Mailbox,
  Network,
  Phone,
  PlugZap,
  RotateCcw,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  WalletCards,
  Wrench,
} from 'lucide-react'
import type { TranslationKey } from '@/lib/i18n'

export type NavLeafItem = {
  path: string
  labelKey?: TranslationKey
  label?: string
  description?: string
  exact?: boolean
  icon?: LucideIcon
}

export type NavItem = NavLeafItem & {
  icon: LucideIcon
  children?: NavLeafItem[]
}

export type NavGroup = {
  id: string
  label: string
  description?: string
  icon?: LucideIcon
  items: NavItem[]
}

export type SettingsNavItem = NavLeafItem & {
  key: string
  icon: LucideIcon
}

export type SettingsNavGroup = {
  id: string
  labelKey: TranslationKey
  label: string
  description?: string
  icon?: LucideIcon
  items: SettingsNavItem[]
}

const dashboardItem: NavItem = {
  path: '/',
  labelKey: 'nav.dashboard',
  label: '总览',
  description: '运行状态、账号分布与桌面环境概览',
  icon: LayoutDashboard,
  exact: true,
}

const taskHistoryItem: NavItem = {
  path: '/history',
  label: '历史任务',
  description: '查看注册、测活、OAuth、Plus 等异步任务记录',
  icon: History,
}

const accountsItem: NavItem = {
  path: '/accounts/chatgpt',
  label: '注册账号',
  description: '账号导入、注册、导出、GetRT、Codex OAuth 与批量操作',
  icon: Users,
}

const registerItem: NavItem = {
  path: '/register',
  label: '注册任务',
  description: '按平台、身份与执行器创建新的账号注册任务',
  icon: UserPlus,
}

const ctfPlusItem: NavItem = {
  path: '/ctf-gpt-plus',
  labelKey: 'nav.ctfGptPlus',
  description: 'PayPal 生成 GPT Plus 链路与导出流程',
  icon: CreditCard,
}

const goPayPlusItem: NavItem = {
  path: '/gopay-gpt-plus',
  labelKey: 'nav.gopayGptPlus',
  description: 'GoPay 账号注册、支付与 ChatGPT Plus 关联',
  icon: WalletCards,
}

const plusManagerItem: NavItem = {
  path: '/plus-manager',
  labelKey: 'nav.plusManager',
  description: 'Plus 账号刷新、手机号绑定与 Codex OAuth 管理',
  icon: Sparkles,
}

const emailGroupsItem: NavItem = {
  path: '/email-groups',
  labelKey: 'nav.emailGroups',
  description: '按三方、Gmail、Hotmail、Outlook、iCloud 管理邮箱分组',
  icon: FolderOpen,
}

const emailFissionItem: NavItem = {
  path: '/email-fission',
  labelKey: 'nav.emailFission',
  description: '选择邮箱分组并生成可追溯的裂变邮箱集合',
  icon: MailPlus,
}

const mailboxLivenessItem: NavItem = {
  path: '/mailbox-liveness',
  labelKey: 'nav.mailboxLiveness',
  description: '从邮箱分组选择批次和类别进行测活',
  icon: MailCheck,
}

const workspaceIdsItem: NavItem = {
  path: '/workspace-ids',
  labelKey: 'nav.workspaceIds',
  description: '维护空间 ID、标签与归属邮箱类型',
  icon: Building2,
}

const proxiesItem: NavItem = {
  path: '/proxies',
  labelKey: 'nav.settings.proxies',
  description: '代理导入、检测、启停与资源池管理',
  icon: Network,
}

const smsPoolItem: NavItem = {
  path: '/accounts/sms-pool',
  labelKey: 'nav.accountsSmsPool',
  description: '维护 PayPal OTP 风控号码黑名单',
  icon: Phone,
}

const settingsItem: NavItem = {
  path: '/settings/general',
  labelKey: 'nav.settings',
  description: '系统、注册策略、邮箱、验证、接码与浏览器配置',
  icon: SettingsIcon,
}

export const SETTINGS_NAV_GROUPS: SettingsNavGroup[] = [
  {
    id: 'system',
    labelKey: 'nav.settingsGroup.system',
    label: '系统',
    description: '外观、系统能力与版本信息',
    icon: Gauge,
    items: [
      { key: 'general', path: '/settings/general', labelKey: 'nav.settings.general', icon: Gauge, description: '外观主题、默认显示与基础偏好' },
      { key: 'advanced', path: '/settings/advanced', labelKey: 'nav.settings.advanced', icon: Wrench, description: '平台能力、求解器与高级开关' },
      { key: 'about', path: '/settings/about', labelKey: 'nav.settings.about', icon: CircleHelp, description: '版本、项目与帮助入口' },
    ],
  },
  {
    id: 'config',
    labelKey: 'nav.settingsGroup.config',
    label: '配置中心',
    description: '注册链路依赖的 provider 和策略',
    icon: SettingsIcon,
    items: [
      { key: 'register', path: '/settings/register', labelKey: 'nav.settings.register', icon: RotateCcw, description: '默认身份、OAuth 与执行器策略' },
      { key: 'mailbox', path: '/settings/mailbox', labelKey: 'nav.settings.mailbox', icon: Mailbox, description: '邮箱接码 provider、导入和默认接码服务' },
      { key: 'captcha', path: '/settings/captcha', labelKey: 'nav.settings.captcha', icon: ShieldCheck, description: '验证码 provider 与求解策略' },
      { key: 'sms', path: '/settings/sms', labelKey: 'nav.settings.sms', icon: Phone, description: '接码 provider、余额和价格查询' },
      { key: 'chatgpt', path: '/settings/chatgpt', labelKey: 'nav.settings.chatgpt', icon: Bot, description: 'CPA、Team Manager 与 Any2Api 同步' },
    ],
  },
  {
    id: 'resources',
    labelKey: 'nav.settingsGroup.resources',
    label: '资源',
    description: '浏览器、代理与外部运行资源',
    icon: PlugZap,
    items: [
      { key: 'proxies', path: '/settings/proxies', labelKey: 'nav.settings.proxies', icon: PlugZap, description: '默认代理配置与代理资源入口' },
      { key: 'bitbrowser', path: '/settings/bitbrowser', labelKey: 'nav.settings.bitbrowser', icon: KeyRound, description: 'BitBrowser Profile 池与自动化资源' },
    ],
  },
]

export const SETTINGS_NAV_ITEMS: SettingsNavItem[] = SETTINGS_NAV_GROUPS.flatMap(group => group.items)

function settingsItemsToNavItems(items: SettingsNavItem[]): NavItem[] {
  return items.map((item) => ({
    path: item.path,
    labelKey: item.labelKey,
    label: item.label,
    description: item.description,
    exact: item.exact,
    icon: item.icon,
  }))
}

const settingsSystemItems = settingsItemsToNavItems(SETTINGS_NAV_GROUPS[0].items)
const settingsConfigItems = settingsItemsToNavItems(SETTINGS_NAV_GROUPS[1].items)
const settingsResourceItems = settingsItemsToNavItems(SETTINGS_NAV_GROUPS[2].items)

export const NAV_ITEMS: NavItem[] = [
  dashboardItem,
  taskHistoryItem,
  accountsItem,
  registerItem,
  ctfPlusItem,
  goPayPlusItem,
  plusManagerItem,
  emailGroupsItem,
  emailFissionItem,
  mailboxLivenessItem,
  workspaceIdsItem,
  proxiesItem,
  smsPoolItem,
  settingsItem,
]

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'workspace',
    label: '工作台',
    description: '总览与任务观察',
    icon: LayoutDashboard,
    items: [dashboardItem, taskHistoryItem],
  },
  {
    id: 'registration',
    label: '账号注册',
    description: '注册、Plus 与账号资产',
    icon: Users,
    items: [accountsItem, registerItem, ctfPlusItem, goPayPlusItem, plusManagerItem],
  },
  {
    id: 'email',
    label: '邮箱中台',
    description: '分组、裂变与测活',
    icon: Mailbox,
    items: [emailGroupsItem, emailFissionItem, mailboxLivenessItem],
  },
  {
    id: 'resources',
    label: '资源管理',
    description: '空间、代理与号码池',
    icon: Network,
    items: [workspaceIdsItem, proxiesItem, smsPoolItem],
  },
  {
    id: 'settings-system',
    label: '系统设置',
    description: '外观、能力与版本',
    icon: Gauge,
    items: settingsSystemItems,
  },
  {
    id: 'settings-config',
    label: '配置中心',
    description: '注册链路 Provider 与策略',
    icon: SettingsIcon,
    items: settingsConfigItems,
  },
  {
    id: 'settings-resources',
    label: '运行资源',
    description: '代理、浏览器与外部资源',
    icon: PlugZap,
    items: settingsResourceItems,
  },
]

export function getSettingsTabFromPath(pathname: string) {
  if (!pathname.startsWith('/settings')) return ''
  const [, , tab] = pathname.split('/')
  return tab || 'general'
}

function matchesPath(pathname: string, item: NavLeafItem) {
  if (pathname === '/settings' && item.path === '/settings/general') return true
  if (item.exact) return pathname === item.path
  return pathname === item.path || pathname.startsWith(`${item.path}/`)
}

export function isNavItemActive(pathname: string, item: NavItem | NavLeafItem) {
  if ('children' in item && item.children?.some(child => matchesPath(pathname, child))) return true
  return matchesPath(pathname, item)
}

export function getNavLabel(item: NavLeafItem, t: (key: TranslationKey) => string) {
  return item.label || (item.labelKey ? t(item.labelKey) : item.path)
}

export function getPageItem(pathname: string): NavLeafItem & { icon?: LucideIcon } {
  if (pathname.startsWith('/settings')) {
    const tab = getSettingsTabFromPath(pathname)
    return SETTINGS_NAV_ITEMS.find(navItem => navItem.key === tab) || settingsItem
  }
  return NAV_ITEMS.find(item => isNavItemActive(pathname, item)) || dashboardItem
}

export function getPageLabel(pathname: string, t: (key: TranslationKey) => string) {
  return getNavLabel(getPageItem(pathname), t)
}

export function getPageDescription(pathname: string) {
  return getPageItem(pathname).description || '控制台页面'
}

export function getPageIcon(pathname: string) {
  return getPageItem(pathname).icon || Activity
}

export function getPageSection(pathname: string) {
  if (pathname.startsWith('/settings')) return '系统设置'
  const group = NAV_GROUPS.find(navGroup => navGroup.items.some(item => isNavItemActive(pathname, item)))
  return group?.label || '控制台'
}
