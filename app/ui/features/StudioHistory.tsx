import { computed, signal, Scroll, Text, View } from "nsgo";
import { Button } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../state";
import { Note } from "../shared/Typography";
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
  const locked = !!p.part.candidate || !!p.part.undo;
  function choose(side: "A" | "B", item: Revision) {
    const [own, other] = side === "A" ? [a, b] : [b, a];
    if (other().version === item.version) other.set(own());
    own.set(item);
  }
  function sideButton(side: "A" | "B", item: () => Revision) {
    return (
      <Button
        testID={"studio-" + side + "-" + item().version}
        text={side}
        size="small"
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
  function diff(key: "body" | "spec") {
    const lines = computed(() => s.go.compareDesign(a()[key], b()[key]) || []);
    return (
      <View class="gap-2">
        <If when={!!a()[key] || !!b()[key]}>
          <Text style={{ fontSize: 13, color: c().muted, fontWeight: 600 }}>
            {t(key === "body" ? "studio.body" : "studioFlow.data")}
          </Text>
          <If when={!lines().length}>
            <Text style={{ color: c().text, fontSize: 14, lineHeight: 21 }}>{a()[key]}</Text>
          </If>
          <Each of={lines()} key="index">
            {(line, index) => (
              <View
                class="flex-row gap-2 rounded-lg p-2"
                testID={"studio-diff-" + key + "-" + line().kind + "-" + index()}
                style={{
                  backgroundColor:
                    line().kind === "add" ? c().tint : line().kind === "remove" ? c().amberTint : c().surface,
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    lineHeight: 21,
                    fontWeight: 700,
                    color: line().kind === "remove" ? c().warn : c().accent,
                  }}
                >
                  {line().kind === "remove" ? "−" : line().kind === "add" ? "+" : " "}
                </Text>
                <Text class="flex-1 min-w-0" style={{ fontSize: 14, lineHeight: 21, color: c().text }}>
                  {line().text || "↵"}
                </Text>
              </View>
            )}
          </Each>
        </If>
      </View>
    );
  }
  const comparison = () => (
    <View class="gap-2 p-3">
      <Text testID="studio-pair" style={{ fontSize: 16, fontWeight: 600, color: c().text }}>
        {label(a()) + " → " + label(b())}
      </Text>
      <If
        when={a().body === b().body && a().spec === b().spec}
        else={
          <View class="flex-row gap-3">
            <Text style={{ fontSize: 13, color: c().warn }}>{"− " + t("studioFlow.remove")}</Text>
            <Text style={{ fontSize: 13, color: c().accent }}>{"+ " + t("studioFlow.add")}</Text>
          </View>
        }
      >
        <Note s={s} text={t("studioFlow.same")} />
      </If>
      {diff("body")}
      {diff("spec")}
    </View>
  );
  function restore(item: () => Revision) {
    return (
      <If when={!locked && item().version > 0 && different(item())}>
        <Button
          testID={"studio-restore-" + item().version}
          variant="tinted"
          size="small"
          text={t("studioFlow.restore", { version: item().version })}
          onPress={() => p.select(item())}
        />
      </If>
    );
  }
  return (
    <View class="flex-1" style={{ backgroundColor: c().surface }}>
      <PanelHeader
        s={s}
        title={t("studio." + p.section) + " · " + t("studioFlow.history")}
        onClose={p.close}
      />
      <If
        when={!p.confirming}
        else={
          <Scroll class="flex-1">
            <View class="self-center gap-4 p-4" style={{ width: "100%", maxWidth: 500 }}>
              <Text style={{ fontSize: 18, fontWeight: 600, color: c().text }}>
                {t("studioFlow.question", { version: p.confirming?.version || 0 })}
              </Text>
              <Note s={s} text={t("studioFlow.warning")} />
              <Text style={{ fontSize: 14, lineHeight: 21, color: c().text, numberOfLines: 4 }}>
                {p.confirming?.body}
              </Text>
              <View class="flex-row flex-wrap gap-2 justify-end">
                <Button
                  testID="studio-restore-cancel"
                  variant="secondary"
                  text={t("common.cancel")}
                  onPress={p.close}
                />
                <Button
                  testID="studio-restore-apply"
                  variant="primary"
                  text={t("studioFlow.apply")}
                  onPress={p.apply}
                />
              </View>
            </View>
          </Scroll>
        }
      >
        <If
          when={s.phone()}
          else={
            <View class="flex-row flex-1">
              <Scroll style={{ width: 270, backgroundColor: c().canvas }}>{list()}</Scroll>
              <Scroll class="flex-1">{comparison()}</Scroll>
            </View>
          }
        >
          <Scroll class="flex-1">
            {list()}
            {comparison()}
          </Scroll>
        </If>
        <View class="gap-2 p-3" style={{ borderTopWidth: 1, borderColor: c().line }}>
          <If when={locked}>
            <Note s={s} text={t("studioFlow.locked")} />
          </If>
          <View class="flex-row flex-wrap justify-end gap-2">
            <Button
              testID="studio-history-back"
              size="small"
              variant="secondary"
              text={t("studio.back")}
              onPress={p.close}
            />
            {restore(a)}
            {restore(b)}
          </View>
        </View>
      </If>
    </View>
  );
}
