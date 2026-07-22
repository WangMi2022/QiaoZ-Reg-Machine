from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

PAGES_WITH_ADAPTERS = {
    "Proxies.tsx": "@/features/proxies",
    "SmsPoolBlacklist.tsx": "@/features/sms-pool",
    "TaskHistory.tsx": "@/features/tasks",
    "Dashboard.tsx": "@/features/dashboard",
    "WorkspaceIds.tsx": "@/features/workspace-ids",
}

FEATURE_FILES = [
    ROOT / "frontend" / "src" / "features" / "proxies" / "api.ts",
    ROOT / "frontend" / "src" / "features" / "proxies" / "model.ts",
    ROOT / "frontend" / "src" / "features" / "proxies" / "components" / "ProxyMetricCard.tsx",
    ROOT / "frontend" / "src" / "features" / "sms-pool" / "api.ts",
    ROOT / "frontend" / "src" / "features" / "sms-pool" / "model.ts",
    ROOT / "frontend" / "src" / "features" / "sms-pool" / "components" / "SmsPoolReasonBadge.tsx",
    ROOT / "frontend" / "src" / "features" / "tasks" / "api.ts",
    ROOT / "frontend" / "src" / "features" / "tasks" / "model.ts",
    ROOT / "frontend" / "src" / "features" / "tasks" / "components" / "TaskMetricCard.tsx",
    ROOT / "frontend" / "src" / "features" / "dashboard" / "api.ts",
    ROOT / "frontend" / "src" / "features" / "dashboard" / "model.ts",
    ROOT / "frontend" / "src" / "features" / "dashboard" / "components" / "DashboardMetricCard.tsx",
    ROOT / "frontend" / "src" / "features" / "workspace-ids" / "api.ts",
    ROOT / "frontend" / "src" / "features" / "workspace-ids" / "model.ts",
    ROOT / "frontend" / "src" / "features" / "workspace-ids" / "clipboard.ts",
]


def test_auxiliary_feature_modules_exist():
    for path in FEATURE_FILES:
        assert path.exists(), path


def test_auxiliary_pages_use_feature_adapters_not_raw_fetch():
    for page_name, feature_import in PAGES_WITH_ADAPTERS.items():
        source = (ROOT / "frontend" / "src" / "pages" / page_name).read_text(encoding="utf-8")
        assert feature_import in source
        assert "apiFetch" not in source
        assert "apiDownload" not in source


def test_task_history_helpers_are_in_tasks_feature():
    page = (ROOT / "frontend" / "src" / "pages" / "TaskHistory.tsx").read_text(encoding="utf-8")
    model = (ROOT / "frontend" / "src" / "features" / "tasks" / "model.ts").read_text(encoding="utf-8")

    assert "function shortId" not in page
    assert "function formatError" not in page
    assert "function shortTaskId" in model
    assert "function formatTaskError" in model
    assert "buildTaskMetrics" in page


def test_dashboard_and_proxy_metrics_are_deep_modules():
    dashboard_page = (ROOT / "frontend" / "src" / "pages" / "Dashboard.tsx").read_text(encoding="utf-8")
    proxies_page = (ROOT / "frontend" / "src" / "pages" / "Proxies.tsx").read_text(encoding="utf-8")

    assert "DashboardMetricCard" in dashboard_page
    assert "buildDashboardMetrics" in dashboard_page
    assert "ProxyMetricCard" in proxies_page
    assert "buildProxyMetrics" in proxies_page
