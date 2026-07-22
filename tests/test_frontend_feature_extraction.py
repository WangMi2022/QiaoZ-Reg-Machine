from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ACCOUNTS_PAGE = ROOT / "frontend" / "src" / "pages" / "Accounts.tsx"
ACCOUNTS_FEATURE_INDEX = ROOT / "frontend" / "src" / "features" / "accounts" / "index.ts"
REGISTER_MODAL = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "RegisterModal.tsx"
ACCOUNTS_API = ROOT / "frontend" / "src" / "features" / "accounts" / "api.ts"
ACCOUNTS_MODEL = ROOT / "frontend" / "src" / "features" / "accounts" / "model.ts"
ADD_MODAL = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "AddAccountModal.tsx"
IMPORT_MODAL = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "ImportAccountsModal.tsx"
EXPORT_MENU = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "ExportAccountsMenu.tsx"
TASK_MODAL = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "ActionTaskModal.tsx"
ACTION_RESULT_MODAL = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "ActionResultModal.tsx"
ACTION_PARAMS_MODAL = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "ActionParamsModal.tsx"
ACCOUNT_DISPLAY = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "AccountDisplay.tsx"
ACCOUNT_ACTION_MENU = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "AccountActionMenu.tsx"
ACCOUNT_DETAIL_MODAL = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "AccountDetailModal.tsx"
ACCOUNT_TASK_LOG_DIALOG = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "AccountTaskLogDialog.tsx"
ACCOUNT_TABLE = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "AccountTable.tsx"
ACCOUNT_TOOLBAR = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "AccountToolbar.tsx"
OPERATIONAL_DIALOGS = ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "OperationalTaskDialogs.tsx"
ACCOUNT_SELECTION_HOOK = ROOT / "frontend" / "src" / "features" / "accounts" / "hooks" / "useAccountSelection.ts"
DEBOUNCED_HOOK = ROOT / "frontend" / "src" / "hooks" / "use-debounced-value.ts"


def test_register_modal_is_extracted_from_accounts_page():
    page_source = ACCOUNTS_PAGE.read_text(encoding="utf-8")
    modal_source = REGISTER_MODAL.read_text(encoding="utf-8")
    feature_source = ACCOUNTS_FEATURE_INDEX.read_text(encoding="utf-8")

    assert "function RegisterModal" not in page_source
    assert "@/features/accounts" in page_source
    assert "export function RegisterModal" in modal_source
    assert "export { RegisterModal }" in feature_source


def test_register_modal_keeps_email_group_selection_flow():
    modal_source = REGISTER_MODAL.read_text(encoding="utf-8")
    api_source = ACCOUNTS_API.read_text(encoding="utf-8")

    assert "listRegistrationEmailGroups(100)" in modal_source
    assert "/email-groups/liveness-groups?limit=${limit}" in api_source
    assert "startRegisterTask" in modal_source
    assert "apiFetch" not in modal_source
    assert "email_group_batch_id" in modal_source
    assert "email_group_category" in modal_source
    assert "从邮箱分组选择" in modal_source


def test_register_modal_passes_chatgpt_sms_provider():
    modal_source = REGISTER_MODAL.read_text(encoding="utf-8")

    assert "sms_settings" in modal_source
    assert "selectedSmsProviders" in modal_source
    assert "extra.sms_provider = selectedSmsChain[0]" in modal_source
    assert "extra.sms_provider_fallbacks = selectedSmsChain.slice(1)" in modal_source
    assert "ProviderFailoverSelector" in modal_source
    assert "手机号接码服务" in modal_source
    assert "98faka Outlook 属于“邮箱接码服务”" in modal_source
    assert "ChatGPT 注册如果进入手机号验证" not in modal_source
    assert "Free 账号可以继续" in modal_source


def test_get_rt_dialog_supports_sms_provider_failover_selector():
    page_source = ACCOUNTS_PAGE.read_text(encoding="utf-8")
    dialogs_source = OPERATIONAL_DIALOGS.read_text(encoding="utf-8")

    assert "getRtSmsProviders" in page_source
    assert "sms_providers: smsProviderChain" in page_source
    assert "sms_provider_fallbacks: smsProviderChain.slice(1)" in page_source
    assert "ProviderFailoverSelector" in dialogs_source
    assert "GetRT 接码服务失败重试顺序" in dialogs_source
    assert "onSmsProvidersChange" in dialogs_source


def test_register_modal_keeps_workspace_join_explicit():
    modal_source = REGISTER_MODAL.read_text(encoding="utf-8")

    assert "autoWorkspaceJoin" in modal_source
    assert "auto_chatgpt_workspace_join" in modal_source
    assert "Workspace/Codex 后续流程" in modal_source
    assert "extra.skip_codex_oauth = true" in modal_source
    assert "不登录 Codex" in modal_source
    assert "const [autoWorkspaceJoin, setAutoWorkspaceJoin] = useState(true)" in modal_source
    assert "const effectiveExecutorType = selection.executorType" in modal_source


def test_accounts_feature_extracts_api_model_and_operational_modals():
    page_source = ACCOUNTS_PAGE.read_text(encoding="utf-8")
    feature_source = ACCOUNTS_FEATURE_INDEX.read_text(encoding="utf-8")
    api_source = ACCOUNTS_API.read_text(encoding="utf-8")
    model_source = ACCOUNTS_MODEL.read_text(encoding="utf-8")

    for module in (ACCOUNTS_API, ACCOUNTS_MODEL, ADD_MODAL, IMPORT_MODAL, EXPORT_MENU, TASK_MODAL, ACTION_RESULT_MODAL, ACTION_PARAMS_MODAL, ACCOUNT_DISPLAY, ACCOUNT_ACTION_MENU, ACCOUNT_DETAIL_MODAL, ACCOUNT_TASK_LOG_DIALOG, ACCOUNT_TABLE, ACCOUNT_TOOLBAR, OPERATIONAL_DIALOGS, ACCOUNT_SELECTION_HOOK, DEBOUNCED_HOOK):
        assert module.exists()

    assert "function AddModal" not in page_source
    assert "function ImportModal" not in page_source
    assert "function ExportMenu" not in page_source
    assert "function ActionTaskModal" not in page_source
    assert "function ActionResultModal" not in page_source
    assert "function ActionParamsModal" not in page_source
    assert "function DisplayMetricCard" not in page_source
    assert "function ActionMenu" not in page_source
    assert "function DetailModal" not in page_source
    assert "TaskLogPanel" not in page_source
    assert "DataTableShell" not in page_source
    assert "apiFetch" not in page_source
    assert "AddAccountModal" in page_source
    assert "ImportAccountsModal" in page_source
    assert "ExportAccountsMenu" in ACCOUNT_TOOLBAR.read_text(encoding="utf-8")
    assert "ActionTaskModal" in page_source
    assert "ActionResultModal" in page_source
    assert "AccountActionMenu" in feature_source
    assert "AccountDetailModal" in page_source
    assert "AccountTaskLogDialog" in page_source
    assert "AccountTable" in page_source
    assert "AccountActionMenu" in ACCOUNT_TABLE.read_text(encoding="utf-8")

    assert "AccountToolbar" in page_source
    assert "CodexOAuthConfirmDialog" in page_source
    assert "GetRtConfirmDialog" in page_source
    assert "GetRtBypassConfirmDialog" in page_source
    assert "useAccountSelection" in page_source
    assert "useDebouncedValue" in page_source
    assert "DataPagination" in page_source
    assert "createPortal" not in page_source
    assert "BROWSER_MODE_OPTIONS" not in page_source

    assert "export * from './api'" in feature_source
    assert "export * from './model'" in feature_source
    assert "listAccounts" in api_source
    assert "runAccountAction" in api_source
    assert "startGetRtTask" in api_source
    assert "STATUS_VARIANT" in model_source
    assert "getDisplayStatus" in model_source

    assert "AccountToolbar" in feature_source
    assert "CodexOAuthConfirmDialog" in feature_source
    assert "useAccountSelection" in feature_source
    assert "getAccountToolbarStats" in model_source
    assert "listRegistrationEmailGroups" in api_source
    assert "startRegisterTask" in api_source
