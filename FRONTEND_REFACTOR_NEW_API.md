# 前端重构优化记录：参考 QuantumNous/new-api

## 参考结论

本次参考 `QuantumNous/new-api` 的 `web/default` 前端结构后，优先吸收以下做法：

1. **布局模块有稳定公开入口**：layout 内部拆分 Header、Sidebar、Shell、配置和类型，页面无需知道布局实现细节。
2. **路由独立成模块**：根入口只负责挂载 Provider、鉴权状态和 Shell，具体页面映射集中在 routes 模块。
3. **导航配置数据化**：导航项、设置子项和面包屑标题从视图中抽离，降低侧边栏改动时的影响范围。
4. **通用状态 Hook 化**：主题、本地持久化状态等横切逻辑从 App 根文件中移出。
5. **功能页后续按 feature 迁移**：高复杂度页面如账号注册、邮箱分组、邮箱裂变可逐步拆为 feature 下的 lib/hooks/components。

## 本轮已落地

- `frontend/src/App.tsx` 变为薄入口，只保留鉴权状态和 Provider 挂载。
- 新增 `frontend/src/config/navigation.tsx`，集中维护主导航、设置子导航、页面标题。
- 新增 `frontend/src/components/layout/*`，拆出：
  - `BrandLogo`
  - `Sidebar`
  - `TopNavbar`
  - `AppShell`
- 新增 `frontend/src/routes/AppRoutes.tsx`，集中维护路由表。
- 新增 `frontend/src/components/auth/LoginScreen.tsx`，登录界面从 App 中拆出。
- 新增：
  - `frontend/src/hooks/use-persistent-state.ts`
  - `frontend/src/hooks/use-theme-mode.ts`

## 后续建议

1. **账号注册 feature 化**
   - 将 `Accounts.tsx` 中注册弹窗、账号表格、批量操作、详情渲染拆到 `features/accounts/`。
   - 目标 Module：`RegistrationLauncher`、`AccountTableModel`、`AccountActions`。

2. **表格 Module 统一**
   - 参考 new-api 的 data-table 包，把分页、空状态、加载态、批量选择、行操作形成统一 Module。
   - 当前 `EmailGroups`、`EmailFission`、`MailboxLiveness` 已有重复分页逻辑，适合下一轮收敛。

3. **邮箱域 feature 化**
   - 将邮箱分组、邮箱裂变、邮箱测活共享的类别、批次、分页、导出逻辑沉到 `features/email/`。
   - 目标是把页面变成组合层，业务规则集中到 hooks/lib。

4. **API Adapter 统一**
   - 在 `lib/api-client.ts` 或 feature 内封装 typed adapter，减少页面直接拼接 URL 和处理异常。

5. **测试面升级**
   - 当前测试主要验证导航静态文本。后续可增加 layout smoke、邮箱分组树、邮箱测活分页等前端结构测试。

## 第二轮落地：共享分页/表格基础 Module

参考 new-api 的 `components/data-table` 组织方式，本轮先抽出本项目最明显重复的分页能力：

- `frontend/src/components/data-table/DataPagination.tsx`
  - 统一分页底栏、上一页/下一页、每页数量选择。
  - 默认分页大小为 `20 / 50 / 100`。
- `frontend/src/hooks/use-pagination.ts`
  - 统一页码、分页大小、范围、当前页数据切片。
  - 支持 `resetKey`，用于搜索词、批次、分组切换后自动回到第一页。

已迁移页面：

- `EmailGroups.tsx` 当前分组结果分页。
- `EmailFission.tsx` 分组邮箱选择分页、裂变结果分页。
- `MailboxLiveness.tsx` 测活结果分页。

新增测试：

- `tests/test_frontend_data_pagination_refactor.py`
  - 验证共享分页 Module 存在。
  - 验证邮箱相关页面已统一使用共享分页 Module。

下一步继续推进：把账号注册和邮箱域页面迁入 `features/*`，并把搜索、导出、选择、测活状态 Badge 等重复行为继续收敛成更深的 Module。

## 第三轮落地：账号注册 feature 初步拆分

参考 new-api 的 `features/*` 组织方式，本轮开始处理最大页面之一 `Accounts.tsx`：

- 新增 `frontend/src/features/accounts/index.ts` 作为账号功能的公开入口。
- 新增 `frontend/src/features/accounts/components/RegisterModal.tsx`。
- 将自动注册弹窗从 `Accounts.tsx` 中抽离，页面只通过 `@/features/accounts` 使用该 Module。
- 保留并验证“从邮箱分组选择”注册邮箱的流程：
  - 读取 `/email-groups/liveness-groups?limit=100`。
  - 提交 `email_group_batch_id`、`email_group_category` 等字段。

新增测试：

- `tests/test_frontend_feature_extraction.py`
  - 验证注册弹窗已从页面中抽离。
  - 验证邮箱分组选择注册流程仍在 RegisterModal 中。

后续继续迁移：账号表格、账号详情弹窗、导入导出、OAuth/GetRT 等账号子流程。

## 第四轮落地：邮箱 feature 共享工具

开始按 new-api 的 `features/*/lib` 思路收敛邮箱域重复实现：

- 新增 `frontend/src/features/email/index.ts` 公开入口。
- 新增 `frontend/src/features/email/lib/clipboard.ts`。
- 新增 `frontend/src/features/email/lib/download.ts`。
- 新增 `frontend/src/features/email/lib/time.ts`。
- `EmailGroups.tsx`、`EmailFission.tsx`、`MailboxLiveness.tsx` 已迁移到共享工具，移除本地重复的复制、CSV 转义、下载、时间格式化实现。

新增测试：

- `tests/test_frontend_email_feature_shared_utils.py`
  - 验证邮箱 feature 公开共享工具。
  - 验证邮箱页面不再保留重复本地工具函数。

## 第五轮落地：邮箱类别模型收敛

继续按 `features/email` 收敛邮箱域概念：

- 新增 `frontend/src/features/email/model.ts`。
- 统一导出：
  - `EmailCategoryKey`
  - `EmailCategory`
  - `EMAIL_CATEGORIES`
  - `FISSION_CHANNELS`
  - `emailCategoryLabel`
- `EmailGroups.tsx`、`EmailFission.tsx`、`MailboxLiveness.tsx` 不再各自维护邮箱类别联合类型。
- 邮箱分组默认类别、裂变渠道、测活分组类别类型都来自同一个 Module。

测试已扩展到验证邮箱页面使用共享类别模型。

## 第六轮落地：账号 feature 深化与账号 Adapter

继续按 new-api 的 feature seam 思路处理 `Accounts.tsx` 的高耦合点：

- 新增 `frontend/src/features/accounts/api.ts`：
  - 收口账号列表、增删改、导入导出、平台动作、批量刷新、Codex OAuth、GetRT 等端点。
  - 页面不再直接拼接账号相关 URL，也不再直接调用 `apiFetch`。
- 新增 `frontend/src/features/accounts/model.ts`：
  - 收口账号状态、展示摘要、主凭证、收银台链接、验证邮箱、CSV 转义等展示模型。
  - `STATUS_VARIANT`、`BROWSER_MODE_OPTIONS`、`ACCOUNT_TOOL_BUTTON_CLASS` 统一由账号 Module 提供。
- 继续抽出账号操作 UI：
  - `AddAccountModal`
  - `ImportAccountsModal`
  - `ExportAccountsMenu`
  - `ActionTaskModal`
- `Accounts.tsx` 现在进一步降为组合层，保留页面状态和少量未完成拆分的展示片段。

架构收益：

- **Seam**：账号页面到后端端点的 seam 已集中在 `features/accounts/api.ts`。
- **Depth**：一个小的 Adapter Interface 隐藏多个账号端点和缓存细节。
- **Locality**：账号展示状态与端点路径的变更集中在 feature Module，而不是散落在页面中。
- **Leverage**：后续拆 `AccountTable`、`AccountDetailModal` 时可复用同一模型和 Adapter。

## 第七轮落地：邮箱 Adapter 与 DataTable Shell

邮箱域继续从页面直连端点迁移到 feature Adapter：

- 新增 `frontend/src/features/email/api.ts`：
  - 邮箱分组：批次列表、分类、按类别导入、查看批次、删除批次/邮箱、测活。
  - 邮箱裂变：历史批次、候选分组、分组邮箱、裂变状态、生成、删除、保存为新分组。
  - 邮箱测活：邮箱池摘要、邮箱分组列表、测活执行。
- `EmailGroups.tsx`、`EmailFission.tsx`、`MailboxLiveness.tsx` 已移除直接 `apiFetch` 调用。
- 新增 data-table 基础壳：
  - `DataTableShell`
  - `DataTableEmptyState`
  - `components/data-table/index.ts`
- `Accounts.tsx` 已开始使用共享 `DataTableShell` 与 `DataTableEmptyState`。

新增/扩展测试：

- `tests/test_frontend_feature_extraction.py`
  - 验证账号 Adapter、模型和操作弹窗已抽离。
- `tests/test_frontend_email_feature_shared_utils.py`
  - 验证邮箱页面使用 `features/email/api.ts`，且不再直接 `apiFetch`。
- `tests/test_frontend_data_pagination_refactor.py`
  - 验证 `DataTableShell` / `DataTableEmptyState` 存在并被账号页使用。

当前仍建议继续的深拆点：

1. `Accounts.tsx` 中的账号详情、动作参数、动作结果、账号表格行仍应继续迁入 `features/accounts/components`。
2. `ActionMenu` 可进一步拆出 `useAccountActionRunner`，把任务轮询、同步动作、打开链接、toast 反馈集中到 hook。
3. 邮箱三页可以继续抽 `useEmailGroupHistory`、`useEmailFissionGroups`、`LivenessStatusBadge`，进一步提升 Module Depth。

## 第八轮落地：账号动作与展示片段继续 deepening

继续削减 `Accounts.tsx` 的浅层堆叠，把账号动作和展示片段沉入账号 feature：

- 新增 `frontend/src/features/accounts/components/AccountDisplay.tsx`：
  - `DisplayMetricCard`
  - `DisplayWarnings`
  - `DisplaySections`
  - `ActionResultHighlights`
- 新增 `ActionResultModal` 与 `ActionParamsModal`，账号页只负责打开对应 Module。
- `Accounts.tsx` 行数从约 2300 行降到约 1600 行，仍可构建运行。

这一步的 **Module Depth** 主要体现在：页面不再关心 action result payload 的高亮规则，也不再持有动作参数表单实现；这些行为背后仍然复杂，但 Interface 变成少量可组合的展示 Module。

## 第九轮落地：路由级代码分割

构建时发现首包 chunk 偏大，本轮将 `AppRoutes` 改为 route-level lazy loading：

- `frontend/src/routes/AppRoutes.tsx` 使用 `React.lazy` + `Suspense`。
- 每个页面独立成为异步 chunk，首包从单个大 JS 拆为多个页面块。
- 新增统一路由加载态，避免切换页面时空白。

构建结果已消除原先的大 chunk 警告，主入口 JS 约 289KB，账号、设置、邮箱等页面按需加载。

## 第十轮落地：账号动作菜单、详情弹窗与任务日志继续下沉

继续对 `Accounts.tsx` 做 deepening，集中处理剩余最重的账号交互片段：

- 新增 `frontend/src/features/accounts/components/AccountActionMenu.tsx`
  - 平台动作加载、动作参数、同步结果、异步任务结果、删除账号、toast 反馈都集中到该 Module。
  - 原页面不再持有 `ActionMenu` 与 `buildActionParamDraft`。
  - toast 图标改为 Lucide `CheckCircle2 / XCircle`，移除结构性符号字符。
- 新增 `frontend/src/features/accounts/components/AccountDetailModal.tsx`
  - 账号详情、Provider Accounts、Platform Credentials、生命周期/凭证编辑全部从页面移出。
- 新增 `frontend/src/features/accounts/components/AccountTaskLogDialog.tsx`
  - Codex OAuth、GetRT、GetRT 绕过模式的任务日志弹窗复用同一个 Module。
- `Accounts.tsx` 当前已降至约 1040 行，只保留页面组合、筛选状态、批量任务入口和账号表格。页面侧的账号端点调用仍保持 0 个直接 `apiFetch`。

架构收益：

- **Module**：账号动作、账号详情、任务日志从页面内联实现变成独立 Module。
- **Interface**：页面只需要知道 `acc / onChanged / onResult / onSave` 等少量 Interface。
- **Depth**：动作任务、结果 payload 高亮、菜单定位、toast、删除确认等复杂 Implementation 被隐藏。
- **Locality**：后续平台动作、新凭证字段、详情展示规则变化不再需要编辑账号页面主体。

验证：

- `cd frontend && npm run build`
- targeted eslint：新增账号 Module、邮箱 Adapter、路由、data-table Module、邮箱页面全部通过。
- `pytest` 前端结构测试：`14 passed, 1 warning`。

## 第十一轮落地：账号表格 Module 下沉

继续处理 `Accounts.tsx` 中最后的大块 UI：

- 新增 `frontend/src/features/accounts/components/AccountTable.tsx`
  - 账号表格、行渲染、邮箱/密码复制、验证邮箱展示、状态徽标、收银台链接、行级动作入口全部迁入账号 feature。
  - `AccountTable` 内部复用 `DataTableShell` 与 `DataTableEmptyState`，页面只传入账号列表、选择状态与回调。
- `Accounts.tsx` 当前降至约 871 行，只保留页面组合状态、批量操作、GetRT/Codex OAuth 配置弹窗和数据加载。
- 页面继续保持账号/邮箱相关 0 个直接 `apiFetch`。

架构收益：

- **Seam**：账号表格的 Interface 现在是 `accounts / selectedIds / onToggle / onChanged / onResult`。
- **Depth**：密码遮罩、状态翻译、验证邮箱、收银台链接、行操作菜单等 Implementation 都藏在表格 Module 内。
- **Locality**：表格列展示、行交互和复制规则集中在一个 Module，后续改账号列表不需要编辑页面主流程。

验证：

- `cd frontend && npm run build` 通过。
- targeted eslint 覆盖新增 `AccountTable` 和相关 feature Module，通过。
- 前端结构测试通过：`14 passed, 1 warning`。

## 第十二轮落地：账号页组合层收敛与服务端分页

本轮继续按 `QuantumNous/new-api` 的 feature-first 思路，把账号页剩余的 toolbar、运行确认弹窗、选择状态和注册 Adapter 下沉：

- 新增 `frontend/src/features/accounts/components/AccountToolbar.tsx`
  - 平台标题、统计 chip、导入/导出/注册/新增、Codex OAuth、GetRT、搜索、状态筛选、刷新额度、批量删除集中为一个深 Module。
- 新增 `frontend/src/features/accounts/components/OperationalTaskDialogs.tsx`
  - `CodexOAuthConfirmDialog`
  - `GetRtConfirmDialog`
  - `GetRtBypassConfirmDialog`
  - 浏览器模式、并发、手机号接码、HAR 捕获等复杂表单从页面移出。
- 新增 `frontend/src/features/accounts/hooks/useAccountSelection.ts`
  - 当前页选择、全选、清空与 resetKey 逻辑集中处理，页面不再直接维护 `Set` 的变更细节。
- 新增 `frontend/src/hooks/use-debounced-value.ts`
  - 搜索防抖从页面 effect 迁入共享 Hook。
- `RegisterModal` 不再直接 `apiFetch`：
  - 新增 `listRegistrationEmailGroups` Adapter。
  - 新增 `startRegisterTask` Adapter。
- `Accounts.tsx` 接入 `DataPagination` 和后端 `/accounts?page&page_size`，账号列表也具备分页显示。
- `Accounts.tsx` 当前从约 871 行降至约 523 行，页面主要剩余职责是组合状态、调用 Adapter、连接各 Module。

架构收益：

- **Module**：账号 toolbar、运行确认弹窗、选择状态、注册任务调用都从页面内联 Implementation 变成独立 Module。
- **Interface**：页面只通过少量 props / hook 返回值连接这些 Module，不再知道 toolbar 内部按钮布局、GetRT 表单字段细节或选择集合更新方式。
- **Seam**：账号注册和邮箱分组读取通过 `features/accounts/api.ts` Adapter 统一进入后端，页面与弹窗不再直接依赖底层 fetch。
- **Depth**：一个 `AccountToolbar` Interface 隐藏多组操作按钮和筛选交互；一个 `GetRtConfirmDialog` Interface 隐藏完整手机号接码表单。
- **Locality**：后续改 GetRT 参数、账号页按钮和分页策略时，修改集中在对应 Module 内。

验证：

- `cd frontend && npm run build` 通过。
- targeted eslint 覆盖 `Accounts.tsx`、新增 toolbar/dialog/hook、账号 api/model、`RegisterModal`，通过。
- 前端结构测试已更新并通过：`tests/test_frontend_feature_extraction.py`、`tests/test_frontend_data_pagination_refactor.py`。

## 第十三轮落地：邮箱 feature 模型与展示辅助下沉

继续处理邮箱三页的浅层重复逻辑，将历史树、测活状态、裂变来源、邮箱池预览等规则集中到 `features/email`：

- 扩展 `frontend/src/features/email/model.ts`
  - 邮箱分组类型：`EmailGroupBatch`、`EmailGroupItem`、`EmailGroupTreeNode`。
  - 邮箱裂变类型：`EmailFissionBatch`、`EmailFissionGroupItem`、`EmailGroupFissionGroup`。
  - 邮箱测活类型：`MailboxPoolSummary`、`MailboxCheckResponse`、`EmailGroupLivenessGroup`。
  - 共享规则：`buildHistoryTree`、`buildOrphanHistoryGroups`、`buildLivenessStats`、`inputEmailCount`、`emailLivenessLabel`、`isGroupItemFissioned`、`previewTextPool`、`parseApiError`。
- 新增 `frontend/src/features/email/components/LivenessStatusBadge.tsx`
  - 邮箱分组测活状态徽标从页面移出，统一使用 Lucide 图标。
- 新增 `frontend/src/features/email/components/MailboxLivenessCards.tsx`
  - 邮箱测活统计卡与结果状态徽标从页面移出。
- `EmailGroups.tsx` 删除历史树、孤儿裂变集合、测活状态、延迟格式化等内联 helper。
- `EmailFission.tsx` 删除输入邮箱计数、测活文案、已裂变判断等内联 helper。
- `MailboxLiveness.tsx` 删除邮箱池解析预览、接口错误解析、统计卡、状态徽标等内联 helper。

架构收益：

- **Module**：邮箱领域规则不再散落在 3 个页面中，而是由 `features/email/model.ts` 和展示 Module 承担。
- **Interface**：页面只调用 `buildHistoryTree` / `previewTextPool` / `isGroupItemFissioned` 等小 Interface，不再知道完整解析与归类细节。
- **Depth**：历史树组织、测活统计、邮箱池格式解析这些复杂 Implementation 藏到更深 Module 后面。
- **Locality**：后续邮箱类别、裂变来源、测活状态文案或邮箱池格式变化，只需改邮箱 feature。

验证：

- targeted eslint 覆盖账号/邮箱新增 Module 与四个核心页面，通过。
- `cd frontend && npm run build` 通过，无大 chunk 警告。
- 前端结构测试通过：`18 passed, 1 warning`。

## 第十四轮落地：低中复杂页面 Adapter 与 Metric Module 收口

继续推进“页面组合层 + feature Adapter”的统一方向，本轮处理了此前仍直接 `apiFetch` 的五个低中复杂页面：

- 新增 `frontend/src/features/proxies/*`
  - `api.ts` 收口代理列表、新增、批量新增、删除、启停、测活端点。
  - `model.ts` 收口代理统计与指标模型。
  - `ProxyMetricCard` 统一代理指标卡展示。
- 新增 `frontend/src/features/sms-pool/*`
  - `api.ts` 收口黑名单读取、恢复号码、清空黑名单端点。
  - `SmsPoolReasonBadge` 下沉风控原因徽标展示。
- 新增 `frontend/src/features/tasks/*`
  - `api.ts` 收口任务列表与终止任务端点。
  - `model.ts` 收口 `shortTaskId`、`formatTaskError`、任务指标统计与任务记录类型。
  - `TaskMetricCard` 下沉任务指标卡。
- 新增 `frontend/src/features/dashboard/*`
  - `api.ts` 收口账号统计与桌面状态端点。
  - `model.ts` 收口 Dashboard 指标、平台颜色、状态 variant。
  - `DashboardMetricCard` 下沉总览指标卡。
- 新增 `frontend/src/features/workspace-ids/*`
  - `api.ts` 收口空间 ID 配置保存。
  - `model.ts` 收口邮箱类型筛选、类型选项、Badge class 与 label。
  - `clipboard.ts` 收口空间 ID 复制兼容逻辑。

已迁移页面：

- `Proxies.tsx`
- `SmsPoolBlacklist.tsx`
- `TaskHistory.tsx`
- `Dashboard.tsx`
- `WorkspaceIds.tsx`

这些页面现在不再直接导入或调用 `apiFetch / apiDownload`，而是通过对应 feature Adapter 访问后端。

架构收益：

- **Seam**：每个低中复杂页面到后端端点的 seam 迁入对应 feature `api.ts`。
- **Adapter**：`features/proxies`、`features/sms-pool`、`features/tasks`、`features/dashboard`、`features/workspace-ids` 成为具体 Adapter。
- **Depth**：指标统计、错误格式化、状态徽标、配置保存等 Implementation 不再暴露在页面中。
- **Locality**：后续改代理、短信池、任务记录、总览或空间 ID 的端点与展示规则，优先改对应 feature Module。

验证：

- 新增 `tests/test_frontend_auxiliary_feature_adapters.py`，验证五个页面已使用 feature Adapter 且无直接 `apiFetch / apiDownload`。
- targeted eslint 覆盖新增 feature 与迁移页面，通过。
- `cd frontend && npm run build` 通过，无大 chunk 警告。
- 前端结构测试通过：`22 passed, 1 warning`。

## 第十一轮落地：重新学习 new-api 主题与任务栏信息架构

根据最新要求，本轮重新拉取并学习 `QuantumNous/new-api` 的 `web/default` 前端实现，重点吸收以下模式：

1. **主题方向**：new-api 使用中性背景、细边框、紧凑内容密度、圆角卡片、浅/深色成对 token，而不是强装饰化后台模板。
2. **侧边栏结构**：root sidebar 按功能域分组；系统设置使用类似 Vercel / Cloudflare 的 drill-in 模式，进入设置后左侧栏切换为设置专属导航并提供返回入口。
3. **页面框架**：页面使用统一 Section/Page Layout，标题、描述、面包屑和内容区域固定，让页面排版先有统一骨架，再逐页深化内部模块。
4. **数据化导航**：导航项、分组、设置子项、页面描述、页面图标集中在 `config/navigation.tsx`，减少页面和布局之间的耦合。

本轮先完成第一批可检查改造：

- 重新规划左侧任务栏：
  - 工作台：总览、任务历史
  - 账号注册：注册账号、注册任务、PayPal 生成 GPT Plus、GoPay 生成 GPT Plus、Plus 管理
  - 邮箱中台：邮箱分组、邮箱裂变、邮箱测活
  - 资源管理：空间 ID、代理资源、短信号码池黑名单
  - 系统：设置入口
- 设置页面改为专属侧栏视图：进入 `/settings/*` 后侧栏只显示系统、配置中心、资源三组设置项，并提供“返回工作台”。
- 新增 `PageScaffold`，所有路由统一获得页面标题、功能描述、图标和内容容器。
- 更新主题 token：从 Sneat 强模板感收敛到 new-api 风格的中性控制台视觉，保留本项目现有 CSS 变量接口，降低回归风险。

架构术语记录：

- **Module**：`config/navigation.tsx` 成为导航信息架构 Module；`PageScaffold` 成为页面骨架 Module。
- **Interface**：页面只需要被路由包裹，不需要了解标题、图标、描述的取值规则。
- **Seam**：路由和页面之间新增统一 PageScaffold seam，后续逐页改内部排版时不再改 AppShell。
- **Adapter**：当前 Sidebar 是导航配置的具体 Adapter，可继续替换为更接近 new-api 的 collapsible / command menu 实现。
- **Depth**：导航配置隐藏路径匹配、设置 tab、页面 chrome 等规则，调用方只读取小 Interface。
- **Locality**：后续新增功能只需改导航配置和路由映射，页面标题、侧栏、面包屑会一起更新。
- **Leverage**：所有页面一次性获得统一排版骨架，后续内部重构能分批进行。

## 第十二轮落地：页面排版基础 Module 与第一批页面重排

本轮开始处理“所有页面排版重新规划编写”的内部页面部分。为了避免每个页面各自堆 Tailwind class，先建立更深的页面布局 Module，再迁移低风险页面。

新增：`frontend/src/components/layout/PageBlocks.tsx`

- `SectionCard`：统一页面内区域卡片，内置标题、描述、操作区和内容区。
- `PageToolbar`：统一筛选、刷新、批量操作等页面工具条。
- `MetricGrid`：统一统计卡栅格。
- `KpiCard`：统一指标卡视觉。
- `StateNotice`：统一提示信息块。

已迁移页面：

- `Dashboard.tsx`
  - 指标卡统一走 `MetricGrid + KpiCard`。
  - 平台分布、桌面状态、状态分布改为 `SectionCard`。
- `TaskHistory.tsx`
  - 新增筛选与刷新工具条。
  - 指标卡统一走 `MetricGrid + KpiCard`。
  - 任务表格改为 `SectionCard` 区域。
- `Proxies.tsx`
  - 新增资源池控制工具条。
  - 指标卡、导入表单、代理列表统一按 `MetricGrid / SectionCard / StateNotice` 排版。
- `SmsPoolBlacklist.tsx`
  - 新增黑名单控制工具条。
  - 新增黑名单数量 KPI。
  - 空状态和明细表格改为 `SectionCard`。

同时更新：

- `frontend/src/components/ui/card.tsx`
  - Card 默认采用 new-api 风格的细边框、统一圆角和中性表面。

架构收益：

- **Module**：页面排版能力从散落的 div/className 收敛为 `PageBlocks` Module。
- **Interface**：页面只声明 title、description、actions、children；视觉细节由 Module 隐藏。
- **Seam**：页面内容与视觉布局之间新增稳定 seam，后续改主题或密度无需逐页改 class。
- **Depth**：少量布局 Interface 承载区域卡片、工具条、KPI、提示块等常用行为。
- **Locality**：视觉调整集中在 `PageBlocks.tsx` 和 `index.css`。
- **Leverage**：下一批迁移邮箱、空间 ID、注册、Plus 等大页面时可复用同一套排版 Module。

验证：

```bash
cd frontend && npm run build
```

结果：通过。

## new-api 架构收口第六批：CTF Plus Adapter 化

本批继续处理“全部页面重构优化”的收尾项：`CtfGptPlus.tsx` 是最后一个仍在页面层直接调用后端端点的大页面，本批将这些端点收口到独立 feature Module。

已落地改造：

- 新增 `frontend/src/features/ctf-plus/`
  - `api.ts`：封装 CTF Plus 页面使用的账号列表、复用账号生成支付链接、注册任务、任务查询、手机号绑定、账号导出、导出状态标记、刷新配额、Codex OAuth、OAuth 回填等 Adapter。
  - `model.ts`：沉淀 CTF Plus 页面相关类型、导出格式、导出路径映射。
  - `index.ts`：统一 feature 出口。
- `CtfGptPlus.tsx`
  - 移除页面层 `apiFetch/apiDownload` 直连。
  - 改为调用 `features/ctf-plus` Adapter Interface。
  - 保留 `triggerBrowserDownload` 作为纯浏览器下载工具，不再把后端端点散落在页面内。

审计结果：

- `frontend/src/pages` 下已无 `apiFetch/apiDownload` 直接调用。
- 页面层旧式 `CardHeader/CardTitle/CardContent` 仍只剩基础 UI 定义文件。
- 结构图标仍使用 Lucide，未发现 emoji 作为结构图标。

架构收益：

- **Module**：CTF Plus 链路从大页面内的端点细节，收口为 `features/ctf-plus` Module。
- **Interface**：页面只需要知道“启动任务 / 查询任务 / 导出 / 标记 / 完成 OAuth”等业务动作，不需要知道 URL 和请求体拼装细节。
- **Seam**：页面和后端端点之间新增稳定 seam，后续换端点、改导出格式或调整请求体时集中修改 Adapter。
- **Adapter**：`features/ctf-plus/api.ts` 成为 CTF Plus 具体后端端点的 Adapter。
- **Depth**：一个较小的 Adapter Interface 隐藏了多个端点和导出格式映射。
- **Locality**：CTF Plus 端点变化、导出格式变化和任务响应兼容逻辑更集中。
- **Leverage**：后续可为 CTF Plus 单独补结构测试，不需要挂载整页才能验证端点映射。

验证：

```bash
cd frontend && npm run build
```

结果：通过。

## new-api 页面重排第二批：邮箱中台与空间 ID

本批继续复用 `PageBlocks`，迁移用户高频使用的邮箱与空间资源页面：

- `EmailGroups.tsx`
  - 顶部操作区改为 `PageToolbar`。
  - 导入、测活、提示状态统一使用 `StateNotice`。
  - 分组统计继续保持分页展示，并对批次/类别浏览保持一致密度。
- `EmailFission.tsx`
  - 顶部裂变控制区改为 `PageToolbar`。
  - 候选邮箱、裂变结果、保存到新分组等区域延续穿梭框/分页结构。
  - 已裂变邮箱标记继续由邮箱 feature model 提供。
- `MailboxLiveness.tsx`
  - 测活配置改为 `SectionCard`。
  - 测活结果保持分页显示，状态提示统一为 `StateNotice`。
- `WorkspaceIds.tsx`
  - 空间 ID、TAG、邮箱类型归属展示改为统一 KPI 与区域卡片。
  - 长 ID 采用截断的 mono 展示，避免撑破表格。

架构收益：

- **Module**：邮箱中台和空间资源页面都接入同一页面布局 Module。
- **Interface**：页面内部只声明工具条、指标、区域和状态，不再重复卡片视觉实现。
- **Seam**：邮箱 feature model/API 与页面排版之间保持清晰 seam。
- **Locality**：分页、状态、裂变标记和空间 ID 展示变更集中在共享 Module 或 feature Module。
- **Leverage**：邮箱分组、裂变、测活和空间 ID 获得一致的扫描密度和操作层级。

验证：

```bash
cd frontend && npm run build
```

结果：通过。

## new-api 页面重排第三批：账号注册与 Plus 链路

本批处理账号注册与 Plus 相关页面，目标是让复杂表单、批量操作和长列表都落到统一控制台排版中。

已迁移页面：

- `Register.tsx`
  - 新增注册任务 `PageToolbar`，主操作固定在顶部。
  - 基础配置、身份选择、执行器、邮箱 provider、接码 provider 改为 `SectionCard`。
  - 当前策略与任务执行状态改为 `MetricGrid + KpiCard`。
  - 等待态、provider 异常、无 provider 等提示统一为 `StateNotice`。
- `PlusManager.tsx`
  - 顶部操作区改为 `PageToolbar`。
  - Plus / Free / Expired / 已绑手机号改为 KPI。
  - Plus 账号列表改为 `SectionCard`，并新增 `DataPagination + usePagination` 分页。
- `GoPayGptPlus.tsx`
  - 顶部流水线操作改为 `PageToolbar`。
  - ChatGPT 账号、已选账号、GoPay 号池、可用 GoPay 改为 KPI。
  - 付款配置改为 `SectionCard`。
  - ChatGPT 账号列表和 GoPay 账号列表均改为 `SectionCard`，并分别新增分页。
- `CtfGptPlus.tsx`
  - 顶部 PayPal Plus 操作改为 `PageToolbar`。
  - Plus 账户、订阅状态、支付链接、已绑手机号改为 KPI。
  - Plus 链路账户表格改为 `SectionCard`，并新增分页。
  - 错误提示统一为 `StateNotice`。
- `Accounts.tsx`
  - 页面错误提示切换为 `StateNotice`，与其它页面的状态反馈一致。

架构收益：

- **Module**：账号注册、Plus 管理、GoPay Plus、CTF Plus 共享 `PageBlocks` 与 `DataPagination`。
- **Interface**：复杂页面以 Toolbar / KPI / Section / Notice / Pagination 组合，不再各自定义页面骨架。
- **Seam**：注册/Plus 页面业务逻辑与视觉布局之间形成稳定 seam。
- **Depth**：一个小的 `usePagination` Interface 隐藏本地长列表分页、范围计算和筛选 reset 逻辑。
- **Locality**：后续调整账号与 Plus 页的数据密度、卡片样式、提示样式、分页样式时，优先修改共享 Module。
- **Leverage**：所有 Plus 链路长列表现在都具备一致分页体验，降低刷新后长列表撑开页面的风险。

验证：

```bash
cd frontend && npm run build
```

结果：通过。

## new-api 页面重排第四批：设置页配置中心拆分与内部重排

本批重点处理用户要求的“设置里的配置页面重新拆开，合理拆分到左侧侧边栏，可一级菜单 + 二级菜单”。当前设置入口采用侧边栏 drill-in：进入 `/settings/*` 后，左侧任务栏切换为设置专属导航。

设置侧边栏现按一级分组 + 二级页面组织：

- 系统
  - 通用：只保留主题和语言，避免混入业务配置。
  - 高级：求解器状态、平台能力矩阵。
  - 关于：版本检查、项目信息。
- 配置中心
  - 注册策略：默认身份、OAuth、执行器、浏览器复用。
  - 邮箱服务：邮箱 provider、Hotmail/Outlook 导入、默认邮箱服务。
  - 验证服务：验证码 provider、协议/浏览器策略。
  - 接码服务：接码 provider、余额和价格工具。
  - ChatGPT：CPA、Team Manager、Any2Api 同步配置。
- 资源
  - 代理资源：代理配置与资源池入口。
  - BitBrowser：Profile 池维护与分页查看。

已落地改造：

- `SettingsPage.tsx`
  - 移除页面内重复标题，标题由 `PageScaffold` 统一提供。
  - 通用页只保留界面/语言偏好。
  - 关于页改为 `PageToolbar + SectionCard`。
- `Settings.tsx`
  - 配置中心页统一使用 `PageToolbar` 展示当前二级页面。
  - 注册策略、ChatGPT 配置改为 `SectionCard`。
  - provider 页提示改为 `StateNotice`。
  - Hotmail/Outlook 导入、验证码当前策略、Provider 列表改为 `SectionCard`。
  - 非嵌入模式的设置指标改为 `MetricGrid + KpiCard`。
- `AdvancedSettings.tsx`
  - 高级页改为 `PageToolbar + MetricGrid + SectionCard`。
  - 求解器和平台能力从散落 section 改为统一区域卡片。
- `BitBrowserProfiles.tsx`
  - Profile 池维护改为 `PageToolbar + MetricGrid + SectionCard`。
  - Profile 列表接入 `DataPagination + usePagination`。
- `ProviderCards.tsx`
  - Provider 设置、测试、删除等后端调用迁入 `features/settings/api.ts` Adapter。
- `features/settings/api.ts / model.ts`
  - 新增求解器、BitBrowser、Provider 测试/删除、动态选项读取等 Adapter Interface。

架构收益：

- **Module**：设置页的系统偏好、配置中心、资源配置开始按真实功能域拆分，而不是堆在一个大配置页里。
- **Interface**：侧边栏二级页面成为用户和路由的稳定 Interface；页面内部通过 PageBlocks 组合。
- **Seam**：设置 UI 到后端端点的 seam 收口到 `features/settings/api.ts`。
- **Adapter**：求解器、平台能力、BitBrowser、Provider 配置现在由 settings Adapter 访问。
- **Depth**：一个设置侧栏 Interface 隐藏配置页面拆分、路由匹配、页面标题和描述规则。
- **Locality**：后续新增配置项时优先改导航配置和 settings feature，不再散落到 AppShell 或页面标题逻辑。
- **Leverage**：所有设置页获得统一 new-api 控制台密度、卡片、提示和分页体验。

验证：

```bash
cd frontend && npm run build
.venv/bin/python -m pytest tests/test_frontend_auxiliary_feature_adapters.py tests/test_frontend_data_pagination_refactor.py tests/test_frontend_feature_extraction.py -q -s
```

结果：构建通过；结构测试 `11 passed, 1 warning`。

## new-api 页面重排第五批：残留旧卡片清理与空间 ID 分页

本批做全页面一致性收尾，重点清理页面层遗留的旧式 `CardHeader/CardTitle/CardContent` 结构，让页面排版完全落到 `PageToolbar / MetricGrid / SectionCard / StateNotice / DataPagination` 这一套 new-api 风格 Module。

已落地改造：

- `EmailGroups.tsx`
  - 导入邮箱、按类别导入、本地分组集合、当前分组结果统一改为 `SectionCard`。
  - 表格区继续保持无内边距数据面板，适配 new-api 控制台高密度扫描。
- `EmailFission.tsx`
  - 选择裂变分组、手动粘贴、本地历史批次、规则说明、当前批次结果统一改为 `SectionCard`。
  - 保留分组邮箱分页和裂变结果分页，交互层级更接近 new-api 的数据页面。
- `WorkspaceIds.tsx`
  - 空间 ID 列表、新增、批量编辑、类型分布统一改为 `SectionCard`。
  - 空间 ID 列表新增 `DataPagination + usePagination`，刷新或导入大量空间 ID 时不会撑开页面。
  - 搜索、邮箱类型筛选和分页范围集中在列表标题区显示。

审计结果：

- 页面层旧式 `CardHeader/CardTitle/CardContent` 已清理完毕，仅基础 UI `components/ui/card.tsx` 保留定义。
- 结构图标继续使用 Lucide，未发现 emoji 作为导航或结构图标。
- 剩余页面直连后端端点主要集中在 `CtfGptPlus.tsx`，后续可继续收口为 `features/ctf-plus` Adapter。

架构收益：

- **Module**：页面骨架 Module 的使用范围覆盖邮箱、空间、设置、账号与 Plus 页面。
- **Interface**：页面排版只暴露 Toolbar / KPI / Section / Notice / Pagination 组合，减少页面各自维护视觉实现的成本。
- **Seam**：空间 ID 长列表的分页 seam 与其它数据页面一致，后续换虚拟列表或服务端分页时更集中。
- **Depth**：`usePagination` 继续用小 Interface 隐藏页码、范围和 page size 计算。
- **Locality**：页面密度、卡片边框、标题区和分页样式都集中到共享 Module。
- **Leverage**：所有主要页面都获得一致的 new-api 控制台排版，长列表可扫描性和刷新稳定性提升。

验证：

```bash
cd frontend && npm run build
```

结果：通过。

## new-api 架构收口第七批：组件层请求 Adapter 收口

本批继续做最终一致性审计：页面层已经无后端直连，本批把仍在共享组件里的请求细节收口到 feature Adapter。

已落地改造：

- `components/tasks/TaskLogPanel.tsx`
  - 移除组件层 `apiFetch` 和 `API_BASE` 直连。
  - 任务详情、任务事件轮询、任务日志 SSE 地址统一走 `features/tasks/api.ts`。
- `features/tasks/api.ts`
  - 新增 `fetchTaskDetail`、`listTaskEvents`、`getTaskLogStreamUrl`。
  - 任务历史页和任务日志面板共享同一个 tasks Module seam。
- `components/UpdateBanner.tsx`
  - 移除组件层 `/system/version` 直连。
  - 改为复用 `features/settings/api.ts` 的 `fetchSystemVersion`。

审计结果：

- `frontend/src/pages` 与 `frontend/src/components` 下已无 `apiFetch/apiDownload` 直接调用。
- 页面层旧式 `CardHeader/CardTitle/CardContent` 仍只剩基础 UI 定义文件。
- 结构图标仍使用 Lucide，未发现 emoji 作为结构图标。

架构收益：

- **Module**：任务日志、更新提示分别回到 tasks/settings feature Module。
- **Interface**：共享组件只依赖“取任务详情 / 取任务事件 / 取版本信息”等动作，不再了解 URL 拼接和后端端点。
- **Seam**：组件到后端请求之间的 seam 从组件层移动到 feature Adapter。
- **Adapter**：`features/tasks/api.ts` 和 `features/settings/api.ts` 成为任务与系统版本请求 Adapter。
- **Depth**：较小的 Adapter Interface 隐藏 SSE URL、事件增量查询、版本接口等请求细节。
- **Locality**：后续调整任务日志接口或系统版本接口时集中在 feature Module。
- **Leverage**：所有页面和共享组件的请求访问风格一致，更利于结构测试和后续维护。

验证：

```bash
cd frontend && npm run build
.venv/bin/python -m pytest tests/test_frontend_auxiliary_feature_adapters.py tests/test_frontend_data_pagination_refactor.py tests/test_frontend_feature_extraction.py tests/test_frontend_email_feature_shared_utils.py -q -s
```

结果：构建通过；结构测试 `18 passed, 1 warning`。

## new-api 最终审计第八批：命名一致性、Auth Adapter 与侧栏测试更新

本批在最终审计中处理三个收尾点，避免“看起来像 new-api，但代码仍残留旧主题/直连请求”的不一致。

已落地改造：

- `features/auth/api.ts / index.ts`
  - 新增认证 Adapter，封装 `/auth/check` 与 `/auth/login`。
  - `App.tsx` 不再直接拼接 `API` 调用认证检查。
  - `LoginScreen.tsx` 不再直接 `fetch` 登录接口，只依赖认证 Module Interface。
- new-api 主题命名统一
  - `sneat-*` 样式类全部改为 `newapi-*`，包括 logo、顶部导航、搜索框、图标按钮、头像按钮、内容栈和登录背景。
  - 保留紧凑中性控制台视觉：深浅主题 token、侧栏 drill-in、卡片边框、数据表横向滚动和 reduced-motion。
- `tests/test_frontend_sidebar_nav.py`
  - 测试从旧的扁平菜单预期更新为当前功能域分组预期。
  - 覆盖主导航五个 Module 分组：工作台、账号注册、邮箱中台、资源管理、系统。
  - 覆盖设置 drill-in 的一级/二级菜单：系统、配置中心、资源。

最终审计口径：

- **Module**：认证、任务、设置、账号、邮箱、空间等请求均有独立 feature Module 承接。
- **Interface**：App/组件只调用 `checkAuthRequirement`、`loginWithPassword` 这类动作 Interface，不再接触 URL 细节。
- **Seam**：认证 seam 从 App 根组件和 LoginScreen 移到 `features/auth`。
- **Adapter**：`features/auth/api.ts` 成为认证请求 Adapter；其它业务 Adapter 保持前几批收口结果。
- **Depth**：new-api 主题命名、页面骨架、导航 drill-in 与请求封装一起隐藏了多处实现细节。
- **Locality**：后续调整认证接口、侧栏分组、设置二级页或主题样式时，修改范围更集中。
- **Leverage**：最终结构测试可同时约束导航规划、懒加载、Adapter seam 和分页/页面排版。

验证建议：

```bash
cd frontend && npm run build
.venv/bin/python -m pytest tests/test_frontend_sidebar_nav.py tests/test_frontend_auxiliary_feature_adapters.py tests/test_frontend_data_pagination_refactor.py tests/test_frontend_feature_extraction.py tests/test_frontend_email_feature_shared_utils.py -q -s
```
