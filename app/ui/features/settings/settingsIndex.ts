import { platform } from "nsgo";
import { t } from "nsgo/i18n";

export const settingSections = [
  { key: "appearance", icon: "palette" },
  { key: "interaction", icon: "sliders-horizontal" },
  { key: "captureTab", icon: "clipboard-list" },
  { key: "aiTab", icon: "sparkles" },
  { key: "dataTab", icon: "database" },
  { key: "aboutTab", icon: "info" },
];
// Index only public labels, never a configured endpoint, account or credential.
const fields: Record<string, Record<string, string[]>> = {
  appearance: {
    theme: ["settings.accent", "settings.teal", "settings.indigo", "finder.theme"],
    logo: ["settings.logo", "settings.coral", "settings.violet", "settings.graphite", "finder.logo"],
    mode: ["settings.mode", "settings.light", "settings.dark", "settings.automatic", "finder.mode"],
    language: ["settings.language", "settings.chinese", "settings.english"],
  },
  interaction: {
    density: ["inbox.density", "inbox.comfortable", "inbox.compact"],
    reduced: ["settings.reduced", "settings.motionHint"],
    closeAction: ["windows", "linux", "macos"].includes(platform.os)
      ? ["windowClose.setting", "windowClose.ask", "windowClose.tray", "windowClose.quit"]
      : [],
    shortcuts: ["settings.shortcuts", "finder.title"],
  },
  captureTab: {
    capture: [
      "capture.title", "settings.global", "settings.manual", "finder.hotkey",
      ...(platform.os === "windows" ? ["capture.copyMode", "capture.copyHint"] : []),
    ],
  },
  aiTab: {
    enable: ["aiSettings.title", "aiSettings.enable"],
    endpoint: ["aiSettings.endpoint"],
    key: ["aiSettings.key", "finder.secret"],
    models: ["aiSettings.models", "aiSettings.fetch", "aiSettings.manual", "ai.model"],
  },
  dataTab: {
    dav: ["backup.remote"],
    local: ["backup.local", "backup.title", "finder.database"],
    password: ["backup.password", "finder.password"],
    username: ["backup.username"],
    endpoint: ["backup.endpoint"],
    schedule: [
      "backup.scope",
      "backupNext.interval",
      "backupNext.retentionSummary",
      "backupNext.retention",
      "backupNext.auto",
      "backupNext.safety",
    ],
  },
  aboutTab: {
    version: ["desk.version", "desk.about"],
    updates: ["updates.title", "updates.check", "updates.startup", "updates.auto", "updates.download"],
    github: ["updates.github", "updates.releases", "updates.issues"],
  },
};
export function settingsTarget(group: string, term: string) {
  const query = term.trim().toLowerCase();
  if (!query) return "";
  return (
    Object.keys(fields[group] || {}).find((id) =>
      fields[group][id].some((key) => t(key).toLowerCase().includes(query)),
    ) || ""
  );
}
export function matchingSettings(term: string) {
  const query = term.trim().toLowerCase();
  return settingSections.filter(
    ({ key }) =>
      t("settings." + key)
        .toLowerCase()
        .includes(query) || !!settingsTarget(key, query),
  );
}
