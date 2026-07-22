from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
EMAIL_FEATURE = ROOT / "frontend" / "src" / "features" / "email" / "index.ts"
PAGES = [
    ROOT / "frontend" / "src" / "pages" / "EmailGroups.tsx",
    ROOT / "frontend" / "src" / "pages" / "EmailFission.tsx",
    ROOT / "frontend" / "src" / "pages" / "MailboxLiveness.tsx",
]


def test_email_feature_exports_shared_utilities():
    source = EMAIL_FEATURE.read_text(encoding="utf-8")
    assert "copyToClipboard" in source
    assert "csvEscape" in source
    assert "downloadText" in source
    assert "formatTime" in source
    assert "EMAIL_CATEGORIES" in source
    assert "FISSION_CHANNELS" in source
    assert "LivenessStatusBadge" in source
    assert "CategoryMailboxCascader" in source
    assert "EMAIL_GROUP_CATEGORY_MAILBOX_MAP_KEY" in source
    assert "export * from './model'" in source


def test_email_pages_import_shared_feature_utilities():
    for page in PAGES:
        source = page.read_text(encoding="utf-8")
        assert "@/features/email" in source
        assert "function formatTime" not in source

    for page in PAGES[:2]:
        source = page.read_text(encoding="utf-8")
        assert "function copyToClipboard" not in source
        assert "function csvEscape" not in source
        assert "function downloadText" not in source


def test_email_pages_use_shared_category_model():
    groups = (ROOT / "frontend" / "src" / "pages" / "EmailGroups.tsx").read_text(encoding="utf-8")
    fission = (ROOT / "frontend" / "src" / "pages" / "EmailFission.tsx").read_text(encoding="utf-8")
    liveness = (ROOT / "frontend" / "src" / "pages" / "MailboxLiveness.tsx").read_text(encoding="utf-8")

    assert "DEFAULT_EMAIL_CATEGORIES" in groups
    assert "FISSION_CHANNELS" in fission
    assert "CategoryKey" in groups
    assert "FissionChannel" in fission
    assert "MailboxLivenessSourceMode" in liveness
    assert "'third_party' | 'gmail' | 'hotline' | 'outlook' | 'icloud'" not in groups + fission + liveness


def test_email_pages_use_email_api_adapter_for_persistent_workflows():
    feature_source = EMAIL_FEATURE.read_text(encoding="utf-8")
    assert "export * from './api'" in feature_source

    for page in PAGES:
        source = page.read_text(encoding="utf-8")
        assert "apiFetch" not in source

    groups = PAGES[0].read_text(encoding="utf-8")
    fission = PAGES[1].read_text(encoding="utf-8")
    liveness = PAGES[2].read_text(encoding="utf-8")

    assert "listEmailGroupBatches" in groups
    assert "checkEmailGroupLiveness" in groups
    assert "generateEmailFission" in fission
    assert "saveEmailFissionBatchToGroup" in fission
    assert "checkMailboxLiveness" in liveness
    assert "getMailboxPoolSummary" in liveness


def test_email_groups_moves_liveness_and_history_helpers_to_feature():
    groups = (ROOT / "frontend" / "src" / "pages" / "EmailGroups.tsx").read_text(encoding="utf-8")
    model = (ROOT / "frontend" / "src" / "features" / "email" / "model.ts").read_text(encoding="utf-8")
    badge = (ROOT / "frontend" / "src" / "features" / "email" / "components" / "LivenessStatusBadge.tsx").read_text(encoding="utf-8")

    for helper in (
        "function buildHistoryTree",
        "function buildOrphanHistoryGroups",
        "function getLivenessLabel",
        "function formatLatency",
    ):
        assert helper not in groups
        assert helper in model

    assert "function LivenessStatusBadge" not in groups
    assert "function LivenessStatusBadge" in badge


def test_email_groups_supports_category_mailbox_cascader_mapping():
    groups = (ROOT / "frontend" / "src" / "pages" / "EmailGroups.tsx").read_text(encoding="utf-8")
    cascader = (ROOT / "frontend" / "src" / "features" / "email" / "components" / "CategoryMailboxCascader.tsx").read_text(encoding="utf-8")
    category_mailbox = (ROOT / "frontend" / "src" / "features" / "email" / "category-mailbox.ts").read_text(encoding="utf-8")
    modal = (ROOT / "frontend" / "src" / "features" / "accounts" / "components" / "RegisterModal.tsx").read_text(encoding="utf-8")

    assert "CategoryMailboxCascader" in groups
    assert "buildCategoryMailboxServiceOptions" in groups
    assert "saveEmailGroupCategoryMailboxMap" in groups
    assert "类别邮箱接码服务" in groups
    assert "级联选择" in cascader
    assert "email_group_category_mailbox_map" in category_mailbox
    assert "resolveCategoryMailboxProviderKey" in modal


def test_email_fission_moves_group_selection_helpers_to_feature():
    fission = (ROOT / "frontend" / "src" / "pages" / "EmailFission.tsx").read_text(encoding="utf-8")
    model = (ROOT / "frontend" / "src" / "features" / "email" / "model.ts").read_text(encoding="utf-8")

    assert "function uniqueInputCount" not in fission
    assert "function livenessLabel" not in fission
    assert "function isGroupItemFissioned" not in fission
    assert "inputEmailCount as countUniqueEmails" in fission
    assert "function emailLivenessLabel" in model
    assert "function isGroupItemFissioned" in model
    assert "type EmailFissionBatch" in model


def test_mailbox_liveness_moves_pool_preview_helpers_to_feature():
    liveness = (ROOT / "frontend" / "src" / "pages" / "MailboxLiveness.tsx").read_text(encoding="utf-8")
    model = (ROOT / "frontend" / "src" / "features" / "email" / "model.ts").read_text(encoding="utf-8")
    cards = (ROOT / "frontend" / "src" / "features" / "email" / "components" / "MailboxLivenessCards.tsx").read_text(encoding="utf-8")

    for helper in (
        "function parseApiError",
        "function previewTextPool",
        "function splitPoolLine",
    ):
        assert helper not in liveness
        assert helper in model

    assert "function StatCard" not in liveness
    assert "function StatusBadge" not in liveness
    assert "MailboxStatCard" in cards
    assert "MailboxStatusBadge" in cards
