import { computed, signal, Scroll, Text, View, platform, windowSize, type YNode } from "nsgo";
import { Button, IconButton } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../state";
import { Note } from "../shared/Typography";
import { ActionFooter } from "../shared/ActionFooter";
import { PanelHeader } from "../shared/PanelHeader";
import { revisionsOf, type Part, type Revision, type Section } from "./design";

export function StudioHistory(p: {
  s: State;
  section: Section;
  part: Part;
  close: () => void;
  confirming: Revision | null;
  apply: () => void;
  select: (item: Revision) => void;
}) {
  const s = p.s,
    c = s.colors;
  const versions = revisionsOf(p.part).reverse();
  const current = { version: 0, body: p.part.body, spec: p.part.spec };
  const different = (item: Revision) => item.body !== current.body || item.spec !== current.spec;
  const items: Revision[] = [current, ...versions];
  const a = signal(!different(versions[0]) && versions.length > 1 ? versions[1] : versions[0]);
  const b = signal(a() === versions[0] ? current : versions[0]);
  const label = (item: Revision) => (item.version ? "v" + item.version : t("studio.draft"));
  const touch = () => s.phone() || platform.idiom === "pad";
  const compact = () => s.phone() && windowSize().height < 570;
  const expanded = signal(items.length <= 5 && !compact());
  const changesOnly = signal(false),
    cursor = signal(-1);
  let scroller: YNode | undefined;
  const locked = !!p.part.candidate || !!p.part.undo;
  function choose(side: "A" | "B", item: Revision) {
    const [own, other] = side === "A" ? [a, b] : [b, a];
    if (other().version === item.version) other.set(own());
    own.set(item);
    resetPosition();
  }
  function sideButton(side: "A" | "B", item: () => Revision) {
    return (
      <Button
        testID={"studio-" + side + "-" + item().version}
        text={side}
        size={s.phone() ? "default" : "small"}
        style={{ minHeight: touch() ? 44 : 28, minWidth: touch() ? 44 : 28 }}
        accessibilityLabel={side + " · " + label(item())}
        variant={(side === "A" ? a() : b()).version === item().version ? "primary" : "outline"}
        onPress={() => choose(side, item())}
      />
    );
  }
  const list = () => (
    <View class="gap-2 p-3">
      <Note s={s} text={t("studioFlow.compare")} />
      <Each of={items} key="index">
        {(item) => (
          <View
            class="flex-row gap-2 items-center py-2"
            style={{ borderBottomWidth: 1, borderColor: c().line }}
          >
            <View class="flex-1 min-w-0 gap-1">
              <Text style={{ fontSize: 14, fontWeight: 600, color: c().text }}>{label(item())}</Text>
              <Text style={{ fontSize: 12, color: c().muted, numberOfLines: 1 }}>{item().body || "—"}</Text>
              <If when={!!item().requirementsVersion}>
                <Note s={s} text={t("studioFlow.source", { version: item().requirementsVersion || 0 })} />
              </If>
            </View>
            {sideButton("A", item)}
            {sideButton("B", item)}
          </View>
        )}
      </Each>
    </View>
  );
  // Compare once per pair. The Go diff can collapse multiple logical lines into a single block.
  const blocks = computed(() =>
    (["body", "spec"] as const).flatMap((field) => {
      const left = a()[field],
        right = b()[field];
      if (!left && !right) return [];
      const changes = left === right ? [{ kind: "same", text: left }] : s.go.compareDesign(left, right) || [];
      return changes.map((change, i) => ({
        ...change,
        field,
        id: `studio-diff-${field}-${change.kind}-${i}`,
      }));
    }),
  );
  const changed = computed(() => blocks().filter((line) => line.kind !== "same"));
  const visible = computed(() => (changesOnly() && changed().length ? changed() : blocks()));
  const summary = computed(() => {
    let added = 0,
      removed = 0;
    for (const change of changed()) {
      const count = (change.text || "").split("\n").length;
      if (change.kind === "add") added += count;
      else removed += count;
    }
    return t("compose.count", { added, removed });
  });
  // Positions include the preceding section label so navigation retains context.
  const positions = new Map<string, number>();
  function resetPosition() {
    cursor.set(-1);
    scroller?.scrollTo({ y: 0, animated: false });
  }
  function jump(step: number) {
    const n = changed().length;
    if (!n) return;
    const index = cursor() < 0 ? (step > 0 ? 0 : n - 1) : (cursor() + step + n) % n;
    cursor.set(index);
    const pos = positions.get(changed()[index].id);
    if (pos !== undefined) scroller?.scrollTo({ y: pos, animated: false });
  }
  const comparison = () => (
    <View class="flex-1 min-h-0">
      <View class="px-3 py-1 gap-1" style={{ borderColor: c().line, borderBottomWidth: 1 }}>
        <View class="flex-row items-center gap-2">
          <Text
            class="flex-1"
            testID="studio-pair"
            style={{ fontSize: 16, fontWeight: 600, color: c().text }}
          >
            {label(a()) + " → " + label(b())}
          </Text>
          <If when={s.phone()}>
            <Button
              testID="studio-versions"
              size="small"
              variant="secondary"
              style={{ height: 44 }}
              text={t(expanded() ? "compose.hide" : "compose.versions")}
              onPress={() => expanded.set(!expanded())}
            />
          </If>
        </View>
        <If when={!compact()}>
          <Note s={s} text={changed().length ? summary() : t("studioFlow.same")} />
        </If>
        <If when={changed().length > 0}>
          <View class="flex-row items-center gap-1">
            <Button
              testID="studio-changes-only"
              size="small"
              style={touch() ? { height: 44 } : {}}
              text={t(changesOnly() ? "compose.all" : "compose.changes")}
              variant={changesOnly() ? "tinted" : "outline"}
              onPress={() => {
                changesOnly.set(!changesOnly());
                resetPosition();
              }}
            />
            <View class="flex-1" />
            <IconButton
              testID="studio-previous-change"
              icon="chevron-up"
              size={touch() ? 44 : 32}
              iconSize={17}
              accessibilityLabel={t("compose.previous")}
              onPress={() => jump(-1)}
            />
            <Text testID="studio-position" style={{ fontSize: 13, color: c().muted }}>
              {cursor() + 1 + " / " + changed().length}
            </Text>
            <IconButton
              testID="studio-next-change"
              icon="chevron-down"
              size={touch() ? 44 : 32}
              iconSize={17}
              accessibilityLabel={t("compose.next")}
              onPress={() => jump(1)}
            />
          </View>
        </If>
      </View>
      <Scroll
        class="flex-1"
        ref={(node) => {
          scroller = node;
        }}
        testID="studio-changes"
      >
        <View class="p-3 gap-1">
          <Each of={visible()} key={(line) => line.id}>
            {(line, index) => (
              <View class="gap-1" onLayout={({ bounds }) => positions.set(line().id, bounds.origin.y)}>
                <If when={!index() || visible()[index() - 1]?.field !== line().field}>
                  <Text style={{ fontSize: 13, color: c().muted, fontWeight: 600 }}>
                    {t(line().field === "body" ? "studio.body" : "studioFlow.data")}
                  </Text>
                </If>
                <View
                  class="flex-row gap-2 rounded-lg p-2"
                  testID={line().id}
                  style={{
                    borderWidth: 1,
                    borderColor: changed()[cursor()]?.id === line().id ? c().accent : "transparent",
                    backgroundColor:
                      line().kind === "add"
                        ? c().tint
                        : line().kind === "remove"
                          ? c().amberTint
                          : c().surface,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      lineHeight: 22,
                      fontWeight: 700,
                      color: line().kind === "remove" ? c().warn : c().accent,
                    }}
                  >
                    {line().kind === "remove" ? "−" : line().kind === "add" ? "+" : " "}
                  </Text>
                  <Text class="flex-1 min-w-0" style={{ fontSize: 15, lineHeight: 22, color: c().text }}>
                    {line().text || "↵"}
                  </Text>
                </View>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
  const restorable = (item: Revision) => !locked && item.version > 0 && different(item);
  const actions = computed(() =>
    [a(), b()].filter(restorable).map((item) => ({
      id: "studio-restore-" + item.version,
      text: t("studioFlow.restore", { version: item.version }),
      variant: "tinted" as const,
      press: () => p.select(item),
    })),
  );
  const confirmActions = () => (
    <ActionFooter
      s={s}
      inline={!s.phone()}
      secondary={{ id: "studio-restore-cancel", text: t("common.cancel"), press: p.close }}
      primary={{ id: "studio-restore-apply", text: t("studioFlow.apply"), press: p.apply }}
    />
  );
  return (
    <View class="flex-1" style={{ backgroundColor: c().surface }}>
      <PanelHeader
        s={s}
        title={t("studio." + p.section) + " · " + t("studioFlow.history")}
        backID={s.phone() ? "studio-history-back" : undefined}
        onClose={p.close}
      />
      <If
        when={!p.confirming}
        else={
          <View class="flex-1">
            <Scroll class="flex-1">
              <View class="self-center gap-4 p-4" style={{ width: "100%", maxWidth: 500 }}>
                <Text style={{ fontSize: 18, fontWeight: 600, color: c().text }}>
                  {t("studioFlow.question", { version: p.confirming?.version || 0 })}
                </Text>
                <Note s={s} text={t("studioFlow.warning")} />
                <Text style={{ fontSize: 14, lineHeight: 21, color: c().text, numberOfLines: 4 }}>
                  {p.confirming?.body}
                </Text>
                <If when={!s.phone()}>{confirmActions()}</If>
              </View>
            </Scroll>
            <If when={s.phone()}>{confirmActions()}</If>
          </View>
        }
      >
        <If
          when={s.phone()}
          else={
            <View class="flex-row flex-1">
              <Scroll style={{ width: 270, backgroundColor: c().canvas }}>{list()}</Scroll>
              {comparison()}
            </View>
          }
        >
          <View class="flex-1">
            <If when={expanded()}>
              <Scroll
                style={{ height: Math.min(190, windowSize().height * 0.24), backgroundColor: c().canvas }}
              >
                {list()}
              </Scroll>
            </If>
            {comparison()}
          </View>
        </If>
        <If when={locked}>
          <View class="p-3">
            <Note s={s} text={t("studioFlow.locked")} />
          </View>
        </If>
        <If
          when={s.phone()}
          else={
            <View
              class="flex-row flex-wrap justify-end gap-2 p-3"
              style={{ borderTopWidth: 1, borderColor: c().line }}
            >
              <Button
                testID="studio-history-back"
                size="small"
                variant="secondary"
                text={t("studio.back")}
                onPress={p.close}
              />
              <Each of={actions()} key="index">
                {(action) => (
                  <Button
                    testID={action().id}
                    size="small"
                    variant={action().variant}
                    text={action().text}
                    onPress={action().press}
                  />
                )}
              </Each>
            </View>
          }
        >
          <If when={actions().length > 0}>
            <ActionFooter
              s={s}
              equal
              secondary={actions().length > 1 ? actions()[0] : undefined}
              primary={actions()[actions().length - 1]}
            />
          </If>
        </If>
      </If>
    </View>
  );
}
