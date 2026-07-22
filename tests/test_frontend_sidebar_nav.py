from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
NAVIGATION_TSX = ROOT / "frontend" / "src" / "config" / "navigation.tsx"
SIDEBAR_TSX = ROOT / "frontend" / "src" / "components" / "layout" / "Sidebar.tsx"
APP_ROUTES_TSX = ROOT / "frontend" / "src" / "routes" / "AppRoutes.tsx"


def _nav_groups_block() -> str:
    source = NAVIGATION_TSX.read_text(encoding="utf-8")
    start = source.index("export const NAV_GROUPS: NavGroup[] = [")
    end = source.index("export function getSettingsTabFromPath", start)
    return source[start:end]


def _settings_groups_block() -> str:
    source = NAVIGATION_TSX.read_text(encoding="utf-8")
    start = source.index("export const SETTINGS_NAV_GROUPS: SettingsNavGroup[] = [")
    end = source.index("export const SETTINGS_NAV_ITEMS", start)
    return source[start:end]


def _contains_string_literal(source: str, value: str) -> bool:
    return f'"{value}"' in source or f"'{value}'" in source


def test_sidebar_top_level_nav_is_grouped_by_function_domain():
    source = NAVIGATION_TSX.read_text(encoding="utf-8")
    block = _nav_groups_block()

    for group_id, label in (
        ("workspace", "工作台"),
        ("registration", "账号注册"),
        ("email", "邮箱中台"),
        ("resources", "资源管理"),
        ("settings-system", "系统设置"),
        ("settings-config", "配置中心"),
        ("settings-resources", "运行资源"),
    ):
        assert _contains_string_literal(block, group_id)
        assert _contains_string_literal(block, label)

    for path in (
        "/",
        "/history",
        "/accounts/chatgpt",
        "/register",
        "/ctf-gpt-plus",
        "/gopay-gpt-plus",
        "/plus-manager",
        "/email-groups",
        "/email-fission",
        "/mailbox-liveness",
        "/workspace-ids",
        "/proxies",
        "/accounts/sms-pool",
        "/settings/general",
    ):
        assert _contains_string_literal(source, path)

    assert _contains_string_literal(source, "注册账号")
    assert "NAV_GROUPS.map" in SIDEBAR_TSX.read_text(encoding="utf-8")


def test_settings_sidebar_is_flat_parent_and_first_level_children_only():
    source = NAVIGATION_TSX.read_text(encoding="utf-8") + "\n" + SIDEBAR_TSX.read_text(encoding="utf-8")
    sidebar_source = SIDEBAR_TSX.read_text(encoding="utf-8")
    nav_block = _nav_groups_block()
    block = _settings_groups_block()

    for group_id, label_key in (
        ("system", "nav.settingsGroup.system"),
        ("config", "nav.settingsGroup.config"),
        ("resources", "nav.settingsGroup.resources"),
    ):
        assert _contains_string_literal(block, group_id)
        assert _contains_string_literal(block, label_key)

    for label_key in (
        "nav.settings.general",
        "nav.settings.register",
        "nav.settings.mailbox",
        "nav.settings.captcha",
        "nav.settings.sms",
        "nav.settings.proxies",
        "nav.settings.chatgpt",
        "nav.settings.bitbrowser",
        "nav.settings.advanced",
        "nav.settings.about",
    ):
        assert _contains_string_literal(source, label_key)

    for tab in (
        "general",
        "register",
        "mailbox",
        "captcha",
        "sms",
        "proxies",
        "chatgpt",
        "bitbrowser",
        "advanced",
        "about",
    ):
        assert _contains_string_literal(source, f"/settings/{tab}")

    for flat_group_id in ("settings-system", "settings-config", "settings-resources"):
        assert _contains_string_literal(nav_block, flat_group_id)
    assert "settingsItemsToNavItems" in source
    assert "getSettingsTabFromPath" in source
    assert "SETTINGS_NAV_GROUPS.map" not in sidebar_source
    assert "currentSettingsTab" not in sidebar_source
    assert "sidebar-settings-panel" not in sidebar_source
    assert "sidebar-settings-group" not in sidebar_source
    assert "getSettingsParentLabel" not in sidebar_source
    assert "返回工作台" not in sidebar_source


def test_routes_are_lazy_loaded_for_smaller_initial_bundle():
    source = APP_ROUTES_TSX.read_text(encoding="utf-8")

    assert "lazy" in source
    assert "Suspense" in source
    assert "RouteFallback" in source
    assert "lazy(() => import('@/pages/Accounts'))" in source
    assert "import Accounts from '@/pages/Accounts'" not in source

    for route in (
        "/history",
        "/email-groups",
        "/email-fission",
        "/mailbox-liveness",
        "/workspace-ids",
        "/settings/:tab",
    ):
        assert _contains_string_literal(source, route)
