import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Sun, Moon, Monitor } from "lucide-react";
import { cn } from "@/lib/utils";
import { LANGUAGE_OPTIONS, formatDate, type Language } from "@/lib/i18n";
import {
  createUnavailableVersionInfo,
  fetchSystemVersion,
  normalizeVersionLabel,
  type VersionInfo,
} from "@/features/settings";
import { useI18n } from "@/lib/i18n-context";
import { Button } from "@/components/ui/button";
import { PageToolbar, SectionCard, StateNotice } from "@/components/layout/PageBlocks";
import {
  RefreshCw,
  CheckCircle,
  ExternalLink,
  Sparkles,
} from "lucide-react";
import Settings from "@/pages/Settings";
import Proxies from "@/pages/Proxies";
import AdvancedSettings from "@/components/settings/AdvancedSettings";
import BitBrowserProfiles from "@/components/settings/BitBrowserProfiles";

/* ------------------------------------------------------------------ */
/*  Theme selector                                                     */
/* ------------------------------------------------------------------ */
const THEME_OPTIONS = [
  { value: "light", labelKey: "settings.theme.light", icon: Sun },
  { value: "dark", labelKey: "settings.theme.dark", icon: Moon },
  { value: "system", labelKey: "settings.theme.system", icon: Monitor },
] as const;

function ThemeSelector({
  theme,
  setTheme,
}: {
  theme: string;
  setTheme: (t: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--chip-bg)] p-1">
      {THEME_OPTIONS.map(({ value, labelKey, icon: Icon }) => (
        <button
          key={value}
          onClick={() => setTheme(value)}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition-all",
            theme === value
              ? "bg-[var(--accent)] text-white shadow-sm"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          )}
        >
          <Icon className="h-4 w-4" />
          {t(labelKey)}
        </button>
      ))}
    </div>
  );
}

function LanguageSelector({
  language,
  setLanguage,
}: {
  language: Language;
  setLanguage: (language: Language) => void;
}) {
  return (
    <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--chip-bg)] p-1">
      {LANGUAGE_OPTIONS.map(({ value, label }) => (
        <button
          key={value}
          onClick={() => setLanguage(value)}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition-all",
            language === value
              ? "bg-[var(--accent)] text-white shadow-sm"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  General tab — theme + default register strategy + browser reuse    */
/* ------------------------------------------------------------------ */
function GeneralTab({
  theme,
  setTheme,
}: {
  theme: string;
  setTheme: (t: string) => void;
}) {
  const { t, language, setLanguage } = useI18n();

  return (
    <div className="space-y-4">
      <PageToolbar
        title="界面与语言"
        description="这里只保留全局外观和语言偏好；注册策略、邮箱、验证、接码等配置已拆到左侧配置中心。"
      />

      <SectionCard
        title={t("settings.theme.title")}
        description={t("settings.theme.desc")}
      >
        <ThemeSelector theme={theme} setTheme={setTheme} />
      </SectionCard>

      <SectionCard title={t("language.title")} description={t("language.desc")}>
        <LanguageSelector language={language} setLanguage={setLanguage} />
      </SectionCard>

      <StateNotice tone="info">
        注册默认身份、OAuth、执行器和浏览器复用已移动到“配置中心 / 注册策略”，避免通用页承担业务配置。
      </StateNotice>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  About tab                                                          */
/* ------------------------------------------------------------------ */
function AboutTab() {
  const { t, language } = useI18n();
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const formatVersion = (value: string) => {
    return normalizeVersionLabel(value, t("common.unknown"));
  };

  const fetchVersion = async () => {
    setChecking(true);
    try {
      setInfo(await fetchSystemVersion());
    } catch {
      setInfo(createUnavailableVersionInfo());
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    fetchVersion();
  }, []);

  return (
    <div className="space-y-4">
      <PageToolbar
        title={t("settings.title.about")}
        description="查看版本状态、项目入口和基础技术信息。"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={fetchVersion}
            disabled={checking}
          >
            <RefreshCw
              className={cn(
                "mr-1.5 h-3.5 w-3.5",
                checking && "animate-spin",
              )}
            />
            {t("update.check")}
          </Button>
        }
      />

      <SectionCard
        title={t("settings.versionInfo")}
        description={t("settings.versionInfo.desc")}
      >
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] divide-y divide-[var(--border)]/50">
          <div className="flex items-center justify-between px-4 py-4">
            <div>
              <div className="text-sm text-[var(--text-muted)]">
                {t("update.currentVersion")}
              </div>
              <div className="mt-0.5 text-xl font-bold tracking-tight text-[var(--text-primary)]">
                {info
                  ? formatVersion(info.current)
                  : checking
                    ? t("common.loading")
                    : "—"}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {info && !info.has_update && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-400">
                  <CheckCircle className="h-3.5 w-3.5" />
                  {t("update.latest")}
                </span>
              )}
            </div>
          </div>

          {info?.has_update && info.latest && (
            <div className="space-y-3 px-4 py-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {t("update.available", { version: info.latest.tag })}
                </span>
              </div>
              {info.latest.name && (
                <div className="text-sm text-[var(--text-secondary)]">
                  {info.latest.name}
                </div>
              )}
              {info.latest.body && (
                <div className="max-h-40 overflow-y-auto rounded-xl bg-[var(--bg-input)] p-3 text-xs leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
                  {info.latest.body}
                </div>
              )}
              {info.latest.published_at && (
                <div className="text-xs text-[var(--text-muted)]">
                  {t("update.publishedAt", {
                    date: formatDate(info.latest.published_at, language),
                  })}
                </div>
              )}
              <Button
                size="sm"
                onClick={() =>
                  info.latest?.html_url &&
                  window.open(info.latest.html_url, "_blank")
                }
              >
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                {t("update.download")}
              </Button>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard title={t("settings.projectInfo")}>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] divide-y divide-[var(--border)]/50">
          <InfoRow label={t("settings.projectName")} value="QiaoZ Reg Machine" />
          <InfoRow
            label={t("settings.techStack")}
            value="FastAPI + React + Electron"
          />
          <InfoRow label={t("settings.license")} value="AGPL-3.0" />
          <InfoRow
            label="GitHub"
            value={
              <a
                href="https://github.com/WangMi2022/QiaoZ-Reg-Machine"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
              >
                github.com/WangMi2022/QiaoZ-Reg-Machine
<ExternalLink className="h-3.5 w-3.5" />
              </a>
            }
          />
        </div>
      </SectionCard>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-4 py-3">
      <span className="text-sm text-[var(--text-muted)]">{label}</span>
      <span className="text-sm font-medium text-[var(--text-primary)]">
        {value}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main settings page                                                 */
/* ------------------------------------------------------------------ */
export default function SettingsPage({
  theme,
  setTheme,
}: {
  theme: string;
  setTheme: (t: string) => void;
}) {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const tab = params.tab || searchParams.get("tab") || "general";

  // Config center sub-tabs: register, mailbox, captcha, sms, chatgpt
  const configTabs = ["register", "mailbox", "captcha", "sms", "chatgpt"];
  const isConfigTab = configTabs.includes(tab);

  return (
    <div className="w-full space-y-4">
      {tab === "general" && <GeneralTab theme={theme} setTheme={setTheme} />}
      {isConfigTab && <Settings embedded defaultTab={tab} />}
      {tab === "proxies" && <Proxies />}
      {tab === "bitbrowser" && <BitBrowserProfiles />}
      {tab === "advanced" && <AdvancedSettings />}
      {tab === "about" && <AboutTab />}
    </div>
  );
}
