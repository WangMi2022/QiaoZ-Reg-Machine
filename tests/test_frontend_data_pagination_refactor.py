from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PAGES = [
    ROOT / "frontend" / "src" / "pages" / "EmailGroups.tsx",
    ROOT / "frontend" / "src" / "pages" / "EmailFission.tsx",
    ROOT / "frontend" / "src" / "pages" / "MailboxLiveness.tsx",
]
PAGINATION = ROOT / "frontend" / "src" / "components" / "data-table" / "DataPagination.tsx"
TABLE_SHELL = ROOT / "frontend" / "src" / "components" / "data-table" / "DataTableShell.tsx"
EMPTY_STATE = ROOT / "frontend" / "src" / "components" / "data-table" / "DataTableEmptyState.tsx"
HOOK = ROOT / "frontend" / "src" / "hooks" / "use-pagination.ts"


def test_shared_pagination_module_exists():
    assert PAGINATION.exists()
    assert TABLE_SHELL.exists()
    assert EMPTY_STATE.exists()
    assert HOOK.exists()
    pagination_source = PAGINATION.read_text(encoding="utf-8")
    hook_source = HOOK.read_text(encoding="utf-8")

    assert "function DataPagination" in pagination_source
    assert "function DataTableShell" in TABLE_SHELL.read_text(encoding="utf-8")
    assert "function DataTableEmptyState" in EMPTY_STATE.read_text(encoding="utf-8")
    assert "DEFAULT_PAGE_SIZE_OPTIONS = [20, 50, 100]" in pagination_source
    assert "function usePagination" in hook_source


def test_email_pages_use_shared_pagination_module():
    for page in PAGES:
        source = page.read_text(encoding="utf-8")
        assert "@/components/data-table/DataPagination" in source
        assert "@/hooks/use-pagination" in source
        assert "<DataPagination" in source
        assert "const PAGE_SIZE_OPTIONS" not in source


def test_accounts_table_uses_shared_data_table_shell():
    page_source = (ROOT / "frontend" / "src" / "pages" / "Accounts.tsx").read_text(encoding="utf-8")
    table_source = (ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "AccountTable.tsx").read_text(encoding="utf-8")

    assert "AccountTable" in page_source
    assert "@/components/data-table" in table_source
    assert "<DataTableShell" in table_source
    assert "<DataTableEmptyState" in table_source


def test_accounts_page_uses_shared_pagination_module():
    page_source = (ROOT / "frontend" / "src" / "pages" / "Accounts.tsx").read_text(encoding="utf-8")

    assert "DataPagination" in page_source
    assert "pageSize" in page_source
    assert "page_size" in (ROOT / "frontend" / "src" / "features" / "accounts" / "api.ts").read_text(encoding="utf-8")
