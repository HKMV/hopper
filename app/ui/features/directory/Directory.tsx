import { HelpNote } from "../../shared/Typography";
import { ActionFooter } from "../../shared/ActionFooter";
import { ConfirmDialog } from "../../shared/dialogs/ConfirmDialog";
import { cleanup, computed, keymap, Scroll, signal, Text, View } from "nsgo";
import { BackHandler } from "nsgo/mobile";
import { Button, Input } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { t } from "nsgo/i18n";
import { type State } from "../../state/workspace";
import { PanelHeader } from "../../shared/PanelHeader";
import { actionStyle } from "../../shared/controls";

export function Directory({ s, kind }: { s: State; kind: "project" | "person" }) {
  const c = s.colors;
  const project = signal("");
  const scope = () => (project() ? "module" : kind);
  const stacked = () => s.phone() && scope() === "project";
  const label = () =>
    project() ? "directory.module" : kind === "project" ? "directory.project" : "directory.person";
  const name = signal("");
  const original = signal("");
  const query = signal(s.directoryQuery());
  const removing = signal("");
  const discard = signal<(() => void) | null>(null);
  const saving = signal(false);
  function protect(next: () => void) {
    if (saving()) return;
    if (name().trim() !== original()) discard.set(next);
    else next();
  }
  const rows = computed(() => {
    s.revision();
    return s.go.directory(scope(), project()) || [];
  });
  const filtered = computed(() => {
    const term = query().trim().toLowerCase();
    return rows().filter((row) => row.name?.toLowerCase().includes(term));
  });
  function reset() {
    original.set("");
    name.set("");
    removing.set("");
    s.notice.set("");
  }
  async function save(remove: boolean) {
    if (saving()) return;
    saving.set(true);
    try {
      const error = await s.go.changeName(
        scope(),
        project(),
        remove ? removing() : original(),
        name(),
        remove,
      );
      if (error) {
        removing.set("");
        s.notice.set(error);
        return;
      }
      reset();
      query.set("");
      s.revision.update((n) => n + 1);
    } catch {
      removing.set("");
      s.notice.set("storage.writeError");
    } finally {
      saving.set(false);
    }
  }
  function openProject(value: string) {
    reset();
    query.set("");
    project.set(value);
  }
  function close() {
    protect(() => {
      if (project()) openProject("");
      else s.navigate(s.tab());
    });
  }
  keymap.bind("escape", close);
  cleanup(
    BackHandler.onBackPress(
      () => {
        close();
        return true;
      },
      { ignoreEscape: true },
    ),
  );
  s.closeDirectory.request = close;
  s.go.editing(true);
  cleanup(() => {
    s.closeDirectory.request = undefined;
    s.go.editing(false);
  });
  return (
    <View class="flex-1">
      <PanelHeader
        s={s}
        directory={kind}
        busy={saving()}
        title={t(
          project() ? "directory.modules" : kind === "project" ? "directory.projects" : "directory.people",
        )}
        backID={s.phone() && project() ? "back-projects" : "close-directory"}
        onClose={close}
        onSave={s.phone() ? () => save(false) : undefined}
        saveID="directory-save"
        saveText={t(original() ? "common.save" : "directory.add")}
      />
      <View class="flex-1 gap-2" style={{ padding: s.phone() ? 16 : 20 }}>
        <If when={project()}>
          <View class="flex-row items-center gap-2">
            <If when={!s.phone()}>
              <Button
                style={actionStyle(s)}
                testID="back-projects"
                variant="secondary"
                text={t("directory.back")}
                onPress={close}
              />
            </If>
            <Text class="flex-1" style={{ color: c().text, fontSize: 15, fontWeight: 600 }}>
              {project()}
            </Text>
          </View>
        </If>
        <View class="flex-row items-center gap-2 rounded-xl p-2" style={{ backgroundColor: c().canvas }}>
          <Input
            testID="directory-name"
            disabled={saving()}
            onSubmit={() => save(false)}
            class="flex-1 min-w-0"
            style={{ height: actionStyle(s).height }}
            value={name()}
            placeholder={t(label())}
            accessibilityLabel={t(label())}
            onChange={({ value }) => {
              name.set(value);
              s.notice.set("");
              removing.set("");
            }}
          />
          <If
            when={s.phone()}
            else={
              <ActionFooter
                s={s}
                inline
                secondary={
                  original()
                    ? { id: "directory-cancel", text: t("common.cancel"), press: () => protect(reset) }
                    : undefined
                }
                primary={{
                  id: "directory-save",
                  text: t(original() ? "common.save" : "directory.add"),
                  busy: saving(),
                  press: () => save(false),
                }}
              />
            }
          >
            <If when={!!original()}>
              <IconButton
                s={s}
                testID="directory-cancel"
                icon="x"
                size={44}
                accessibilityLabel={t("common.cancel")}
                disabled={saving()}
                onPress={() => protect(reset)}
              />
            </If>
          </If>
        </View>
        <HelpNote s={s} id="directory" summary={t("directory.summary")} detail={t("directory.hint")} />
        <If when={rows().length > 6 || !!query()}>
          <Input
            testID="directory-search"
            style={{ height: actionStyle(s).height }}
            value={query()}
            placeholder={t("directory.search")}
            onChange={({ value }) => query.set(value)}
          />
        </If>
        <Scroll class="flex-1">
          <If when={!filtered().length}>
            <Text class="py-5" style={{ color: c().muted, fontSize: 14 }}>
              {t(
                rows().length
                  ? "directory.noMatch"
                  : project()
                    ? "directory.noModules"
                    : kind === "project"
                      ? "directory.empty"
                      : "directory.noPeople",
              )}
            </Text>
          </If>
          <Each of={filtered()} key={(row) => row.name}>
            {(row) => (
              <View
                class={stacked() ? "gap-2 py-3" : "flex-row items-center gap-2 py-3"}
                style={{ borderBottomWidth: 1, borderColor: c().line }}
              >
                <View class={stacked() ? "gap-1" : "flex-1 min-w-0 gap-1"}>
                  <Text style={{ color: c().text, fontWeight: 600, fontSize: 15 }}>{row().name}</Text>
                  <Text style={{ color: c().muted, fontSize: 12 }}>
                    {t("directory.count", { count: row().count || 0 })}
                  </Text>
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <If when={scope() === "project"}>
                    <Button
                      testID={"modules-" + row().name}
                      style={actionStyle(s)}
                      variant="tinted"
                      text={t("directory.moduleCount", { count: row().moduleCount || 0 })}
                      onPress={() => protect(() => openProject(row().name || ""))}
                    />
                  </If>
                  <Button
                    testID={"rename-" + row().name}
                    style={actionStyle(s)}
                    variant="outline"
                    text={t("directory.rename")}
                    onPress={() =>
                      protect(() => {
                        reset();
                        original.set(row().name || "");
                        name.set(original());
                      })
                    }
                  />
                  <Button
                    testID={"remove-" + row().name}
                    style={actionStyle(s)}
                    variant="secondary"
                    text={t("directory.remove")}
                    disabled={!!row().count || !!row().moduleCount}
                    onPress={() =>
                      protect(() => {
                        reset();
                        removing.set(row().name || "");
                      })
                    }
                  />
                </View>
              </View>
            )}
          </Each>
        </Scroll>
      </View>
      <If when={!!removing()}>
        <ConfirmDialog
          s={s}
          id="directory-remove"
          title={t("directory.confirm")}
          description={removing()}
          cancelID="cancel-remove"
          cancel={() => removing.set("")}
          confirmID="confirm-remove"
          confirmText={t("directory.remove")}
          busy={saving()}
          confirm={() => save(true)}
        />
      </If>
      <If when={!!discard()}>
        <ConfirmDialog
          s={s}
          id="directory-unsaved"
          title={t("preferences.discardName")}
          description={name().trim() || original()}
          cancelID="directory-stay"
          cancel={() => discard.set(null)}
          confirmID="directory-discard"
          confirmText={t("uxedit.discard")}
          confirm={() => {
            const next = discard();
            discard.set(null);
            next?.();
          }}
        />
      </If>
    </View>
  );
}
