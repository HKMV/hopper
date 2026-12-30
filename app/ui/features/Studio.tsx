import { Clipboard, cleanup, computed, signal, Scroll, Text, View } from "nsgo";
import { Button, Input, Switch, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { draft, requestData, suggestedField } from "hopper/native";
import type { State } from "../state";
import { PanelHeader } from "../shared/PanelHeader";
import { Note } from "../shared/Typography";
import { AISettings } from "./AISettings";
import { DesignPreview } from "./DesignPreview";
import { reviewedRules, baseline, confirmed, delivery, readBook, sections, type Book, type Part, type Section } from "./design";

export function Studio(p: { save: () => void; s: State; draft: () => draft; setDraft: (d: draft) => void }) {
  const s = p.s, c = s.colors;
  const book = signal(readBook({ ...p.draft(), text: s.capture()?.text || p.draft().text }));
  const kind = signal<Section>("requirements");
  const part = computed(() => book()[kind()]);
  const config = signal(s.go.aiSettings());
  const includeDirectory = signal(false), contextOpen = signal(false), compare = signal(false);
  const error = signal(""), copied = signal(false), busy = signal(false);
  const pending = signal<requestData | null>(null);
  const wide = () => !s.phone() && kind() !== "ui";
  const baseReady = () => confirmed(book(), p.draft(), "requirements");
  const canDesign = () => kind() === "requirements" || baseReady();
  const isApproved = () => confirmed(book(), p.draft(), kind());
  const status = (key: Section) => {
    const doc = book()[key];
    if (key !== "requirements" && doc.approved && !baseReady()) return "review";
    if (confirmed(book(),p.draft(),key)) return "confirmed";
    if (doc.basis && doc.basis !== baseline(book(),p.draft(),key)) return "review";
    return doc.body || doc.candidate ? "draft" : "empty";
  };
  let sequence = 0;
  function stop() {
    sequence++;
    if (busy()) s.go.cancelAI();
    busy.set(false);
    pending.set(null);
  }
  cleanup(stop);
  function back() {
    stop();
    s.studio.set(false);
  }
  function update(changes: Partial<Book>, fields: Partial<draft> = {}) {
    const next = { ...book(), ...changes };
    pending.set(null);
    book.set(next);
    p.setDraft({ ...p.draft(), ...fields, design: JSON.stringify(next) });
    copied.set(false);
    error.set("");
  }
  function patch(change: Partial<Part>) {
    update({ [kind()]: { ...part(), ...change } });
  }
  function select(key: Section) {
    if (busy()) return;
    pending.set(null);
    error.set("");
    compare.set(false);
    editingSpec.set(false);
    kind.set(key);
  }
  const changed = computed(() => {
    if (kind() === "requirements" || !part().basis) return "";
    return (s.go.changedRules(reviewedRules(part()), book().requirements.approved) || []).join(", ");
  });
  const editingSpec = signal(false);
  const validSpec = computed(() => !part().spec || s.go.validPreview(part().spec));
  function prepare() {
    if (!p.draft().text?.trim()) { error.set("editor.emptyText"); return; }
    if (!canDesign()) { error.set("ai.baseline"); return; }
    inspecting.set(false);
    pending.set({ kind: kind(), language: t("studio.language"), requirements: book().requirements.approved,
      previous: part().body, previousSpec: part().spec, context: book().context, answers: book().answers, instruction: part().instruction,
      directory: kind() === "requirements" && includeDirectory() });
    error.set("");
  }
  async function generate() {
    const request = pending();
    if (!request || busy()) return;
    const token = ++sequence;
    busy.set(true);
    error.set("");
    try {
      const response = await s.go.generateDesign(p.draft(),request);
      if (sequence !== token) return;
      if (response.error || !response.body) { error.set(response.error || "ai.invalid"); return; }
      patch({ candidate: response });
      pending.set(null);
      compare.set(false);
    } catch {
      if (sequence === token) error.set("ai.connection");
    } finally {
      if (sequence === token) busy.set(false);
    }
  }
  const revisions = computed(() => {
    const proposed = part().candidate?.body;
    if (!proposed || !part().body || kind() === "ui") return [];
    return (s.go.changedRules(part().body, proposed) || []).filter(id =>
      s.go.mergeRule(part().body, proposed, id) !== part().body);
  });
  function adoptRule(id: string) {
    const body = s.go.mergeRule(part().body, part().candidate?.body || "", id);
    patch({body});
  }
  function useProposal() {
    const next = part().candidate;
    if (!next?.body) return;
    const previous = part();
    const revised = { ...previous, body: next.body, spec: next.spec || "", candidate: undefined,
      basis: baseline(book(), p.draft(),kind()), instruction: "" };
    if (kind() === "requirements" && !wide()) showSource.set(true);
    if (kind() === "requirements") update({ requirements: revised, questions: next.questions || [], fields: next.fields || [] });
    else update({ [kind()]: revised });
  }
  function approve() {
    if (!validSpec() || !canDesign() || !part().body.trim()) return;
    patch({ approved: part().body, approvedSpec: part().spec, version: part().version + 1,
      basis: baseline(book(), p.draft(),kind()) });
    compare.set(false);
  }
  const names: Record<string, keyof draft> = {
    title: "headline", project: "project", module: "module", owner: "owner", days: "days", plan: "plan",
  };
  function available(field: suggestedField) {
    const name = names[field.name || ""];
    if (!name || p.draft()[name] || !field.quote || !p.draft().text?.includes(field.quote)) return false;
    if (name === "module") return !!p.draft().project && s.go.suggestions(p.draft().project || "")?.includes(field.value || "");
    return true;
  }
  function apply(field: suggestedField) {
    if (!available(field)) return;
    const key = names[field.name || ""];
    update({ fields: book().fields.filter((v) => v.name !== field.name) }, { [key]: field.value });
  }
  async function copy() {
    try {
      await Clipboard.writeText(delivery(book(), p.draft()));
      copied.set(true);
    } catch { error.set("studio.copyFailed"); }
  }
  const label = (id: string) => <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("studio." + id)}</Text>;
  function area(id: string, value: () => string, change: (text: string) => void, height: number) {
    return <Input testID={"studio-" + id} multiline disabled={busy()} accessibilityLabel={t("studio." + id)}
      style={{ height }} value={value()} placeholder={t("studio." + id + "Hint")} onChange={({value}) => change(value)} />;
  }
  function sourcePanel() {
    return (
      <View class="gap-3" style={{ padding: s.phone() ? 14 : 20, backgroundColor: c().canvas }}>
        {label("source")}
        <Text style={{ fontSize: 14, color: c().text, lineHeight: 21 }}>{p.draft().text || t("editor.emptyText")}</Text>
        <If when={book().original !== p.draft().text}>
          <Note s={s} text={t("studio.original") + "\n" + book().original} />
        </If>
        <Button testID="studio-context-toggle" variant="outline" size="small" text={t("studio.context")} onPress={() => contextOpen.set(!contextOpen())} />
        <If when={contextOpen()}>
          {area("context", () => book().context, (context) => update({context}), 116)}
        </If>
        <If when={kind() === "requirements"}>
          <View class="flex-row items-center gap-2">
            <Text class="flex-1" style={{fontSize: 13,color:c().text}}>{t("studio.directory")}</Text>
            <Switch testID="studio-directory" checked={includeDirectory()} disabled={!!pending()} accessibilityLabel={t("studio.directory")} onChange={({checked}) => includeDirectory.set(checked)} />
          </View>
          <If when={book().fields.length > 0}>
            {label("suggestions")}
            <Each of={book().fields} key="index">{(item) => (
              <View class="gap-1">
                <Text style={{color:c().text,fontSize:13}}>{t(item().name === "title" ? "studio.titleField" : "studio." + item().name) + " · " + item().value}</Text>
                <Note s={s} text={"“" + item().quote + "”"} />
                <Button testID={"accept-" + item().name} disabled={!available(item()) || busy()} variant="tinted" size="small" text={t("studio.apply")} onPress={() => apply(item())} />
              </View>
            )}</Each>
          </If>
          <If when={book().questions.length || book().answers}>
            {label("answers")}
            <Each of={book().questions} key="index">{(q) => <Text style={{color:c().text,fontSize:13}}>{q()}</Text>}</Each>
            {area("answers", () => book().answers, (answers) => update({answers}), 96)}
          </If>
        </If>
      </View>
    );
  }
  function sectionPanel() {
    return (
      <View class="gap-3" style={{padding:s.phone()?14:20}}>
        <View class="flex-row items-center gap-2">
          <Text class="flex-1" style={{fontSize:16,fontWeight:600,color:c().text}}>{t("studio."+kind())}</Text>
          <View class="rounded-lg px-2 py-1" style={{backgroundColor:c().tint}}>
            <Text style={{color:status(kind())==="review"?c().warn:c().accent,fontSize:12}}>{t("studio."+status(kind())) + (part().version ? " · v"+part().version : "")}</Text>
          </View>
        </View>
        <If when={!canDesign()}>
          <Note s={s} text={t("ai.baseline")} />
          <Button testID="to-requirements" size="small" variant="tinted" text={t("studio.requirements")} onPress={() => select("requirements")} />
        </If>
        <If when={!!changed()}>
          <Note s={s} text={t("studio.changed") + " · " + changed()} />
        </If>
        <If when={part().candidate?.body}>
          <View class="gap-3 rounded-xl p-3" style={{backgroundColor:c().tint}}>
            {label("proposed")}
            <Text style={{fontSize:14,lineHeight:21,color:c().text}}>{part().candidate?.body}</Text>
            <If when={!!part().candidate?.spec}>
              <DesignPreview s={s} spec={part().candidate?.spec || ""} />
            </If>
            <View class="flex-row flex-wrap gap-2">
              <Each of={revisions()} key="index">{(id) => (
                <Button testID={"studio-merge-" + id()} variant="outline" size="small" text={t("studio.mergeRule") + " " + id()} onPress={() => adoptRule(id())} />
              )}</Each>
              <Button testID="studio-adopt" variant="primary" text={t("studio.adopt")} onPress={useProposal} />
              <Button testID="studio-reject" variant="secondary" text={t("studio.discard")} onPress={() => patch({candidate:undefined})} />
            </View>
          </View>
        </If>
        <If when={part().approved && (part().approved !== part().body || part().approvedSpec !== part().spec)}>
          <Button variant="outline" size="small" text={t("studio.compare")} onPress={() => compare.set(!compare())} />
          <If when={compare()}>
            <Note s={s} text={part().approved} />
            <If when={!!part().approvedSpec && part().spec !== part().approvedSpec}>
              <DesignPreview s={s} spec={part().approvedSpec} />
            </If>
            <Button variant="secondary" text={t("studio.restore")} onPress={() => patch({body:part().approved,spec:part().approvedSpec})} />
          </If>
        </If>
        {area("body",() => part().body, (body) => patch({body}),s.phone()?156:228)}
        <If when={kind() === "ui" && !part().candidate}>
          <Button testID="studio-edit-preview" variant="outline" size="small" text={t("studio.spec")} onPress={() => editingSpec.set(!editingSpec())} />
          <If when={editingSpec()}>
            {area("spec", () => part().spec, (spec) => patch({spec}), 150)}
          </If>
        </If>
        <If when={!!part().spec && validSpec()}>
          <DesignPreview s={s} spec={part().spec} />
        </If>
        <If when={!validSpec()}><Note s={s} text={t("designPreview.invalid")} /></If>
        <If when={!part().candidate && !pending()}>
          <If when={!!config().enabled}>
            {area("instruction",() => part().instruction,(instruction) => patch({instruction}),64)}
          </If>
          <View class="flex-row flex-wrap gap-2">
            <If when={!!config().enabled} else={<Button testID="studio-config" variant="tinted" text={t("studio.configureAI")} onPress={() => s.aiSetup.set(true)} />}>
              <Button testID="studio-prepare" variant="tinted" disabled={!canDesign()} text={t(part().body ? "studio.revise" : "studio.generate")} onPress={prepare} />
            </If>
            <Button testID="studio-confirm" variant="primary" disabled={!validSpec() || !canDesign() || !part().body.trim() || isApproved()} text={t(isApproved()?"studio.confirmed":"studio.confirm")} onPress={approve} />
          </View>
        </If>
        <If when={pending() !== null}>
          <View class="rounded-lg p-3 gap-2" style={{backgroundColor:c().tint}}>
            {label("send")}
            <Note s={s} text={(config().model || "") + " · " + (config().endpoint || "")} />
            <Note s={s} text={t("studio.privacy") + (pending()?.directory ? " " + t("studio.names") : "")} />
            <Button testID="studio-payload" size="small" variant="secondary" text={t("studio.inspect")} onPress={() => inspecting.set(!inspecting())} />
            <If when={inspecting()}><Text style={{color:c().text,fontSize:12}}>{payload()}</Text></If>
            <View class="flex-row flex-wrap gap-2">
              <If when={!busy()} else={<Note s={s} text={t("studio.generating")} />}>
                <Button testID="studio-send" variant="primary" text={t(error()?"studio.retry":"studio.send")} onPress={generate} />
              </If>
              <Button testID="studio-cancel" variant="secondary" text={t("common.cancel")} onPress={stop} />
            </View>
          </View>
        </If>
        <If when={error()}><Text style={{fontSize:13,color:c().warn}}>{t(error())}</Text></If>
      </View>
    );
  }
  const inspecting=signal(false);
  const payload=() => pending() ? s.go.designPayload(p.draft(),pending()!) : "";
  const layout = () => <View class="flex-1">
    <PanelHeader s={s} title={t("studio.title")} onClose={back} />
    <View class="gap-2" style={{paddingHorizontal:s.phone()?12:20,paddingVertical:10,borderBottomWidth:1,borderColor:c().line,backgroundColor:c().surface}}>
      <Tabs variant="segmented" size="small" accessibilityLabel={t("studio.title")} options={sections.map(value => ({value,label:t("studio."+value),testID:"studio-"+value}))} value={kind()} onChange={({value}) => select(value as Section)} />
      <If when={!p.draft().parentID && !p.draft().finished && isApproved()}>
        <View class="flex-row justify-end">
          <Button size="small" testID="studio-split" variant="tinted" disabled={busy()} text={t("split.convert") + " · " + t("studio." + kind())} onPress={() => {stop();s.splitPage.set(kind());}} />
        </View>
      </If>
    </View>
    <If when={wide()} else={
      <Scroll class="flex-1">
        <View style={{paddingHorizontal:12,paddingTop:8}}>
          <Button size="small" variant={showSource()?"tinted":"secondary"} testID="studio-source" text={t("studio.source")} onPress={() => showSource.set(!showSource())} />
        </View>
        <If when={showSource()}>{sourcePanel()}</If>
        {sectionPanel()}
      </Scroll>
    }>
      <View class="flex-1 flex-row">
        <Scroll style={{width:272,backgroundColor:c().canvas,borderRightWidth:1,borderColor:c().line}}>{sourcePanel()}</Scroll>
        <Scroll class="flex-1">{sectionPanel()}</Scroll>
      </View>
    </If>
    <View class="gap-2" style={{borderTopWidth:1,borderColor:c().line,padding:s.phone()?10:16,backgroundColor:c().surface}}>
      <Note s={s} text={t("studio.saveHint")} />
      <View class="flex-row flex-wrap items-center gap-2">
        <Button testID="studio-copy" size="small" variant="outline" disabled={!book().requirements.approved} text={t(copied()?"studio.copied":"studio.export")} onPress={copy} />
        <View class="flex-1" />
        <Button testID="studio-back" size="small" variant="secondary" text={t("studio.back")} onPress={back} />
        <Button testID="studio-save" size="small" variant="primary" disabled={busy()} text={t("common.save")} onPress={p.save} />
      </View>
    </View>
  </View>;
  const showSource=signal(false);
  return (
    <If when={s.aiSetup()} else={layout()}>
      <AISettings s={s} close={() => { s.aiSetup.set(false); config.set(s.go.aiSettings()); }} />
    </If>
  );
}
