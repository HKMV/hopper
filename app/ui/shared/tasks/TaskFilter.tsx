import { computed, signal, Text, View } from "nsgo";
import { Button as Trigger } from "nsgo/base";
import { Icon, Input, Radio, RadioGroup, Select } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";

// On touch, ui.Select would open a second sheet on top of the filter sheet.
// Expand the chosen field in place and keep the reset/result bar available.
export function TaskFilter(p: {
  s: State;
  id: string;
  title: string;
  value: string;
  options: { value: string; label: string }[];
  change: (value: string) => void;
  empty?: string;
  searchable?: boolean;
  expanded: boolean;
  expand: (id: string) => void;
}) {
  const c = p.s.colors;
  const query = signal("");
  const options = computed(() => {
    const q = query().trim().toLowerCase();
    const list = p.options.filter((it) => it.label.toLowerCase().includes(q));
    return p.empty && !q ? [{ value: "", label: p.empty }, ...list] : list;
  });
  const label = () => p.options.find((it) => it.value === p.value)?.label || p.empty || "";
  return (
    <If
      when={p.s.phone()}
      else={
        <Select
          testID={p.id}
          style={{ width: "100%" }}
          accessibilityLabel={p.title}
          searchable={p.searchable}
          placeholder={p.empty}
          value={p.value}
          options={p.options}
          onChange={({ value }) => p.change(value)}
          onClear={p.empty ? () => p.change("") : undefined}
        />
      }
    >
      <View class="gap-1" style={{ borderBottomWidth: 1, borderColor: c().line }}>
        <Trigger
          testID={p.id}
          class="flex-row items-center gap-2 active:opacity-75"
          accessibilityLabel={p.title + " · " + label()}
          expanded={p.expanded}
          style={{ minHeight: 52 }}
          onPress={() => {
            query.set("");
            p.expand(p.expanded ? "" : p.id);
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: 600, color: c().text }}>{p.title}</Text>
          <Text
            class="flex-1 min-w-0"
            style={{
              textAlign: "right",
              numberOfLines: 1,
              fontSize: 14,
              color: p.expanded ? c().accent : c().muted,
            }}
          >
            {label()}
          </Text>
          <Icon name={p.expanded ? "chevron-left" : "chevron-right"} color={c().muted} size={16} />
        </Trigger>
        <If when={p.expanded}>
          <View class="gap-1 pb-2">
            <If when={p.searchable && p.options.length > 5}>
              <Input
                testID={p.id + "-search"}
                accessibilityLabel={p.title}
                placeholder={p.title}
                value={query()}
                style={{ height: 44 }}
                onChange={({ value }) => query.set(value)}
              />
            </If>
            <If
              when={!!options().length}
              else={<Text style={{ color: c().muted }}>{t("work.noMatch")}</Text>}
            >
              <RadioGroup accessibilityLabel={p.title}>
                <Each of={options()} key={(it) => it.value}>
                  {(it) => (
                    <Radio
                      testID={p.id + "-" + it().value}
                      text={it().label}
                      checked={p.value === it().value}
                      style={{ minHeight: 44 }}
                      onChange={() => {
                        p.change(it().value);
                        p.expand("");
                      }}
                    />
                  )}
                </Each>
              </RadioGroup>
            </If>
          </View>
        </If>
      </View>
    </If>
  );
}
