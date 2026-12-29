import { computed, cleanup, signal, Scroll, Text, View } from "nsgo";
import { Button, Input, Switch } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { draft, splitRow, splitSource, splitPlan } from "hopper/native";
import type { State } from "../state";
import { AISettings } from "./AISettings";
import { PanelHeader } from "../shared/PanelHeader";
import { confirmed, readBook, sections, type Section } from "./design";

type ReviewProps = {
  s: State;
  draft: () => draft;
  rows: () => splitRow[];
  setRows: (rows: splitRow[]) => void;
  close: () => void;
  commit: () => Promise<string>;
};

export function Split(p: ReviewProps) {
  const s = p.s, c = s.colors;
  const doc = readBook(p.draft());
  const config = computed(() => {s.aiSetup();return s.go.aiSettings();});
  const active = signal(p.rows()[0]?.code || "");
  const source = signal(s.splitPage() || "raw");
  const pending = signal(false), busy = signal(false), saving = signal(false), error = signal("");

  const matches = s.go.similarRequests(p.draft()) || [];
  const linked = s.go.linkedWork(p.draft().id) || [];
  const choices = ["raw", ...sections.filter(k => confirmed(doc,p.draft(),k))];
  const review = computed(() => s.go.reviewSplit(p.draft(),p.rows()));
  const focus = () => p.rows().findIndex(r => r.code === active());
  const row = () => p.rows()[focus()] || {} as splitRow;
  const hint = (i: number) => review().rows?.[i];
  const frozen = () => busy() || saving();

  function patch(change: Partial<splitRow>) {
    p.setRows(p.rows().map(r => r.code === active() ? {...r,...change} : r));
    error.set("");
  }
  function input(): splitSource {
    if (source() === "raw") return {kind:"raw", requirements:p.draft().text || "", language:t("studio.language"), version:0};
    const section = source() as Section;
    const part = doc[section];
    return {kind:section, version:part.version, language:t("studio.language"), requirements:doc.requirements.approved,
      design:section === "requirements" ? "" : part.approved + (part.approvedSpec ? "\n" + part.approvedSpec : "")};
  }
  const material = computed(() => input());
  const preview = computed(() => s.go.splitPayload(material()));
  const label = (key:string) => <Text style={{color:c().text,fontSize:14,fontWeight:600}}>{t("split."+key)}</Text>;
  const note = (value:string) => <Text style={{color:c().muted,fontSize:12,lineHeight:18}}>{value}</Text>;
  function append(plan:splitPlan) {
    if (plan.error || !plan.rows?.length) {error.set(plan.error || "ai.invalid");return;}
    const rows = p.rows();
    if (rows.length + plan.rows.length > 40) {error.set("split.limit");return;}
    const ids = plan.rows.map(r => r.code);
    if (ids.some((id,i) => !id || ids.indexOf(id)!==i)) {error.set("split.badCode");return;}
    const remap = (id:string) => {
      const i = ids.indexOf(id);
      return i < 0 ? "?"+id : "T"+(rows.length+i+1);
    };
    const added = plan.rows.map(r => ({ ...r, code:remap(r.code||""),needs:(r.needs||[]).map(remap) }));
    p.setRows([...rows,...added]);
    active.set(added[0].code);
    error.set("");
    pending.set(false);
  }
  let sequence = 0;
  function stop() {
    sequence++;
    if (busy()) s.go.cancelAI();
    busy.set(false);
    pending.set(false);
  }
  cleanup(stop);
  async function generate() {
    if (frozen()) return;
    const token = ++sequence;
    busy.set(true);
    error.set("");
    try {
      const response = await s.go.proposeSplit(material());
      if (sequence === token) append(response);
    } catch { if (sequence===token) error.set("ai.connection"); }
    finally { if (sequence===token) busy.set(false); }
  }
  async function commit() {
    if (frozen() || review().error || !review().count || pending()) return;
    saving.set(true);
    try { error.set(await p.commit()); }
    catch { error.set("storage.writeError"); }
    finally { saving.set(false); }
  }
  function toggle(code: string) {
    const needs=row().needs || [];
    patch({needs:needs.includes(code)?needs.filter(n=>n!==code):[...needs,code]});
  }
  function field(name: "title"|"body"|"acceptance"|"days"|"owner"|"plan"|"reference", height = 0) {
    return <View class="gap-1 min-w-0" style={{flexGrow:1,flexBasis:"auto"}}>
      {label(name==="title"?"taskTitle":name)}
      <Input testID={"split-"+name} accessibilityLabel={t("split."+name)} multiline={height>0} style={height?{height}:{}}
        value={row()[name] || ""} placeholder={name==="plan"?"YYYY-MM-DD":t("split."+name+"Hint")}
        disabled={frozen()} onChange={({value}) => patch({[name]:value})} />
    </View>;
  }
  function sources() {
    return <View class="gap-3 p-4">
      {label("source")}
      <View class="flex-row flex-wrap gap-2">
        <Each of={choices} key="index">{(id) => (
          <Button testID={"split-source-"+id()} size="small" variant={source()===id()?"tinted":"outline"} disabled={frozen()}
            text={t(id()==="raw"?"split.raw":"studio."+id())} onPress={() => {source.set(id());pending.set(false);error.set("");}} />
        )}</Each>
      </View>
      <Text style={{color:c().text,fontSize:14,lineHeight:20}}>{material().design || material().requirements}</Text>
      <If when={matches.length>0}>
        {label("similar")}
        <Each of={matches} key="index">{(v) => <Text style={{color:c().warn,fontSize:13}}>{v()}</Text>}</Each>
      </If>
      <If when={linked.length>0}>
        {label("linked")}
        <Each of={linked} key="index">{(v) => note(v())}</Each>
      </If>
      {note(t("split.localHint"))}
      <View class="flex-row flex-wrap gap-2">
        <Button testID="split-local" variant="tinted" disabled={frozen()} text={t("split.local")} onPress={() => append(s.go.splitLines(material()))} />
        <Button testID="split-prepare" variant="outline" disabled={frozen()} text={t("split.generate")} onPress={() => {error.set("");pending.set(true);}} />
      </View>
      <If when={pending()}>
        <View class="gap-2 rounded-xl p-3" style={{backgroundColor:c().tint}}>
          <If when={!!config().enabled} else={<Button variant="secondary" text={t("studio.configureAI")} onPress={() => s.aiSetup.set(true)} />}>
            {note((config().endpoint||"")+" · "+(config().model||""))}
            {note(t("split.disclosure"))}
            <Text style={{color:c().text,fontSize:12}}>{preview()}</Text>
            <Button testID="split-send" variant="primary" disabled={!preview()||busy()} text={t(busy()?"studio.generating":"studio.send")} onPress={generate} />
          </If>
          <Button testID="split-cancel" variant="secondary" text={t("common.cancel")} onPress={stop} />
        </View>
      </If>
    </View>;
  }
  function candidates() {
    return <View class="p-4 gap-3">
      <View class="flex-row items-center gap-2">
        <Text class="flex-1" style={{color:c().text,fontWeight:600,fontSize:16}}>{t("split.list")+" · "+p.rows().length}</Text>
        <If when={!!p.rows().length}>
          <Button testID="split-clear" size="small" variant="secondary" text={t("split.remove")} disabled={frozen()} onPress={() => {p.setRows([]);active.set("");error.set("");}} />
        </If>
        <Button testID="split-add" size="small" variant="outline" text={t("split.add")} disabled={frozen()} onPress={() => append({rows:[{code:"new",selected:true}]})} />
      </View>
      <If when={!p.rows().length}>{note(t("split.empty"))}</If>
      <Each of={p.rows()} key="index">{(item,i) => (
        <View class="gap-1 rounded-lg p-2" style={{backgroundColor:active()===item().code?c().tint:c().canvas}}>
          <View class="flex-row items-center gap-2">
            <View class="flex-1 min-w-0 gap-1">
              <Text style={{fontSize:14,fontWeight:600,color:c().text}}>{item().code+"  "+(item().title || t("split.untitled"))}</Text>
              {note((item().days || "—")+" "+t("split.days")+" · "+(item().owner || t("split.unassigned")) + (item().needs?.length?" ← "+item().needs?.join(", "):""))}
            </View>
            <If when={!hint(i())?.existing}>
              <Switch testID={"split-select-"+item().code} checked={!!item().selected} disabled={frozen()} accessibilityLabel={t("split.include")+" "+item().code} onChange={({checked}) => {active.set(item().code||"");patch({selected:checked});}} />
            </If>
          </View>
          <If when={!!hint(i())?.similar}>
            <Text style={{fontSize:13,color:c().warn}}>{(hint(i())?.existing?t("split.exists")+" #"+hint(i())?.existing:t("split.match"))+" · "+hint(i())?.similar}</Text>
          </If>
          <Button size="small" testID={"split-edit-"+item().code} variant="secondary" disabled={frozen()} text={t("split.edit")} onPress={() => active.set(item().code||"")} />
        </View>
      )}</Each>
      <If when={!!active() && focus()>=0}>
        <View class="gap-3">
          {label("edit")}
          {note(active()+" · "+t("split.editHint"))}
          {field("title")}
          {field("body",86)}
          {field("acceptance",72)}
          {field("reference")}
          <View class="flex-row gap-2">{field("owner")}{field("days")}</View>
          {field("plan")}
          {label("needs")}
          {note(t("split.depHint"))}
          <View class="flex-row flex-wrap gap-2">
            <Each of={p.rows().filter(r=>r.code!==active()).map(r=>r.code||"")} key="index">{(code) => (
              <Button size="small" testID={(row().needs?.includes(code())?"split-linked-":"split-need-")+code()} variant={row().needs?.includes(code())?"primary":"outline"} text={(row().needs?.includes(code())?"✓ ":"")+code()} disabled={frozen()} onPress={() => toggle(code())} />
            )}</Each>
          </View>
          <Each of={(row().needs || []).filter(n=>!p.rows().some(r=>r.code===n))} key="index">{(id) => (
            <Button size="small" variant="secondary" text={t("split.removeNeed")+" "+id()} onPress={() => toggle(id())} />
          )}</Each>
        </View>
      </If>
    </View>;
  }
  const screen = () => <View class="flex-1">
    <PanelHeader s={s} title={t("split.title")} onClose={p.close} />
    <If when={s.phone()} else={
      <View class="flex-1 flex-row">
        <Scroll style={{width:300,backgroundColor:c().canvas}}>{sources()}</Scroll>
        <Scroll class="flex-1">{candidates()}</Scroll>
      </View>
    }>
      <Scroll class="flex-1">{sources()}{candidates()}</Scroll>
    </If>
    <View class="gap-2 p-3" style={{borderTopWidth:1,borderColor:c().line}}>
      <If when={error() || (p.rows().length && review().error)}>
        <Text testID="split-error" style={{color:c().warn,fontSize:13}}>{t(error()||review().error||"split.nothing")}</Text>
      </If>
      {note(t("split.scope"))}
      <View class="flex-row items-center gap-2">
        <Text testID={review().error?"split-problem":"split-ready"} class="flex-1" style={{fontSize:13,color:c().text}}>{String(review().count||0)+" "+t("split.count")+" · "+(review().total||"0")+" "+t("split.days")}</Text>
        <Button testID="split-back" size="small" variant="secondary" disabled={saving()} text={t("studio.back")} onPress={p.close} />
        <Button testID="split-save" size="small" variant="primary" text={t("split.confirm")} disabled={!!review().error||!review().count||!!pending()||frozen()} onPress={commit} />
      </View>
    </View>
  </View>;
  return <If when={s.aiSetup()} else={screen()}><AISettings s={s} close={() => s.aiSetup.set(false)} /></If>;
}
