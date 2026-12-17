import { useRuleColors } from "@/theme/workplace";
import { useRef, useState } from "react";
import { Keyboard, Modal, View } from "react-native";
import {
  BookOpen,
  CalendarDays,
  FileCheck,
  Info,
  Pencil,
  SlidersHorizontal,
} from "lucide-react-native";
import { Temporal } from "@js-temporal/polyfill";
import { Field } from "@/ui/form-controls";
import { DropdownField } from "@/ui/dropdown-field";
import { LunaChoiceMenu } from "@/ui/luna-choice-menu";
import { InlineNotice } from "@/ui/design-system";
import { ProfileDateField } from "@/features/settings/profile-date-field";
import { usePflegeShiftProfile } from "@/application/pflegeshift-provider";
import { RuleBackground } from "./rule-background";
import { Hint, questionTitles, shortAnswers, ruleHint } from "./rule-visuals";
import { LimitInput, RuleField, PeriodNote, Explanation } from "./rule-fields";
import {
  ChoiceSheet,
  Choices,
  FlowPage,
  Headline,
  LinkAction,
  OverviewLink,
  Progress,
  Welcome,
  MainButton,
  ExampleWeek,
  sections,
} from "./flow-layout";
import { RuleOverview, shiftLabels as shiftChoices, topicStep } from "./overview";
import {
  ALL_WORKPLACE_DATES,
  changeRuleForAllDates,
  changeRule,
  isoDate,
  questionIds,
  rulesAt,
  validateRule,
  type QuestionId,
  type WorkplaceData,
  type WorkplaceRule,
} from "@/domain/workplace-rules";
import { draftFor, isAgreedShortRestDraft, ruleInput, topics, type Draft } from "./questions";
type Sheet =
  "answer" | "source" | "date" | "example" | "basis" | "anchor" | "confirm" | "skip" | "details";
const sheetTitles: Record<Sheet, string> = {
  answer: "Antwort ändern",
  details: "Deine Angaben",
  source: "Wie verbindlich ist die Regel?",
  date: "Ab wann gilt die Regel?",
  example: "Beispiel aus der Pflege",
  basis: "Hintergrund",
  anchor: "Freies Wochenende",
  confirm: "Alle Zeiträume ersetzen?",
  skip: "Für später aufheben?",
};
const sourceOptions = { agreed: "Verbindlich vereinbart", usual: "So planen wir üblicherweise" };
function Select({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string | null;
  choices: Record<string, string>;
  onChange: (v: string) => void;
}) {
  const options = Object.entries(choices).map(([value, label]) => ({ value, label }));
  return (
    <LunaChoiceMenu
      label={label}
      value={value}
      options={options}
      onChange={(value) => {
        Keyboard.dismiss();
        onChange(value);
      }}
      field={{ inlineLabel: false }}
      testPrefix="workplace-native"
      fallback={
        <DropdownField
          label={label}
          value={value ?? "Auswählen"}
          options={options}
          onChange={onChange}
        />
      }
    />
  );
}
const dutyChoices = {
  all: "Alle Dienste",
  regular: "Regulärer Dienst",
  standby: "Bereitschaftsdienst",
  callout: "Einsatz aus der Rufbereitschaft",
};

export type Save = (update: (current: WorkplaceData) => WorkplaceData) => Promise<void>;
type Screen = "intro" | "overview" | "answer" | "details";

function detailValue(d: Draft) {
  const shifts: Record<string, string> = shiftChoices;
  const enter = "Eintragen";
  switch (d.mode) {
    case "average":
      return d.count && d.weeks ? "Ø " + d.count + " Tage in " + d.weeks + " Wochen" : enter;
    case "monthly":
      return d.count ? d.count + " pro Monat" : enter;
    case "rolling":
      return d.count && d.weeks ? d.count + " in " + d.weeks + " Wochen" : enter;
    case "recovery":
      return d.count && d.unit && d.nights
        ? d.count + (d.unit === "days" ? " Tage" : " Std.") + " ab " + d.nights + " Nächten"
        : enter;
    case "switch":
      return d.from && d.to ? shifts[d.from] + " → " + shifts[d.to] : enter;
    case "duration":
      if (!d.duty || !d.gross) return enter;
  }
  return d.hours ? d.hours + " Std." : enter;
}
function matchesDraft(rule: WorkplaceRule, draft: Draft) {
  const initial = draftFor(rule);
  return [...Object.keys(initial), ...Object.keys(draft)].every(
    (key) => initial[key] === draft[key],
  );
}
export function RuleFlow({
  data,
  today,
  entry,
  save,
  onClose,
}: {
  data: WorkplaceData;
  today: string;
  entry: "intro" | "overview";
  save: Save;
  onClose: () => void;
}) {
  const { profile } = usePflegeShiftProfile();
  const [screen, setScreen] = useState<Screen>(entry);
  const [guided, setGuided] = useState(entry === "intro");
  const [id, setId] = useState<QuestionId>("week"),
    [draft, setDraft] = useState<Draft>({ mode: "" });
  const [date, setDate] = useState(today);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState<WorkplaceRule>();
  const [allDates, setAllDates] = useState(true);
  const [sheet, setSheet] = useState<{
    which: Sheet;
    draft: Draft;
    date: string;
    allDates: boolean;
  } | null>(null);
  const lock = useRef(false);
  const topic = topics[id],
    mode = draft.mode,
    known = !!mode && mode !== "none" && mode !== "unknown";
  // A suggested value for a long rest must never become an agreement when the user types a shorter time.
  const source =
    draft.source ||
    (mode === "rest" && Number(draft.hours?.replace(",", ".")) >= 11 ? "agreed" : "");
  function openRule(key: QuestionId, from: string, edit: boolean) {
    const saved = rulesAt(data.history, from)[key];
    setOriginal(saved);
    const value = draftFor(saved);
    const versions = data.history.filter((row) => row.rules[key]);
    setAllDates(
      versions.length === 0 || (versions.length === 1 && versions[0]?.from === ALL_WORKPLACE_DATES),
    );
    setId(key);
    setDate(from);
    setDraft(value);
    setError("");
    setScreen(edit && value.mode ? "details" : "answer");
  }
  function begin(key: QuestionId = "week") {
    setGuided(true);
    openRule(key, today, false);
  }
  function newAnswer(answer: Draft) {
    // Leave custom rest agreements for the user to confirm. Keep individual exception settings.
    const next = { ...answer };
    if (draft.onRequest) next.onRequest = draft.onRequest;
    if (answer.mode !== "rest" && answer.mode !== "none" && answer.mode !== "unknown") {
      next.source = draft.source || "agreed";
    }
    setDraft(next);
    setError("");
  }
  function changeMode(value: string) {
    if (mode !== value)
      newAnswer(value === "rest" ? { mode: value, duty: "regular" } : { mode: value });
  }
  function field(key: string, value: string) {
    setDraft((old) => {
      const next = { ...old, [key]: value };
      if (
        key === "hours" &&
        old.mode === "rest" &&
        old.source === "agreed" &&
        Number(old.hours?.replace(",", ".")) >= 11 &&
        Number(value.replace(",", ".")) < 11
      )
        delete next.source;
      return next;
    });
    setError("");
  }
  async function commit(exit = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (exit) {
        await save((old) => ({ ...old, handled: true }));
        onClose();
        return;
      }
      if (!mode) throw Error("Bitte wähle eine Antwort aus.");
      if (!allDates && !isoDate.safeParse(date).success)
        throw Error("Bitte wähle ein gültiges Datum.");
      if (known && !source)
        throw Error(
          mode === "rest" && !draft.hours
            ? "Trage zuerst die Ruhezeit unter „Angaben“ ein."
            : "Wähle die Verbindlichkeit der Regel aus.",
        );
      if (mode === "duration" && !draft.gross) throw Error("Gib an, ob Pausen enthalten sind.");
      let rule;
      try {
        // A legacy rest rule may not carry the newer explicit agreement flag.
        rule =
          original && matchesDraft(original, draft)
            ? original
            : validateRule(id, ruleInput({ ...draft, source }));
      } catch {
        throw Error(
          mode === "alternate"
            ? "Wähle den Samstag eines freien Wochenendes oder lass das Feld leer."
            : "Prüfe bitte den Wert und die Angaben zu deiner Regel.",
        );
      }
      const next = questionIds
        .slice(questionIds.indexOf(id) + 1)
        .find((key) => key !== "recovery" || rule.mode !== "off");
      const finished = guided && !next;
      await save((old) => ({
        ...(allDates ? changeRuleForAllDates(old, id, rule) : changeRule(old, date, id, rule)),
        handled: old.handled || finished,
      }));
      if (!guided) {
        setScreen("overview");
        return;
      }
      if (next) {
        openRule(next, allDates ? today : date, false);
        return;
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen. Versuche es erneut.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function back() {
    if (lock.current) return;
    setError("");
    if (screen === "overview") {
      if (entry === "intro") void commit(true);
      else onClose();
      return;
    }
    if (screen === "intro") {
      if (entry === "overview") {
        setScreen("overview");
        return;
      }
      void commit(true);
      return;
    }
    if (!guided) {
      setScreen("overview");
      return;
    }
    if (screen === "details") {
      setScreen("answer");
      return;
    }
    const previous = questionIds
      .slice(0, questionIds.indexOf(id))
      .filter((key) => key !== "recovery" || rulesAt(data.history, date).night?.mode !== "off")
      .at(-1);
    if (previous) openRule(previous, date, false);
    else setScreen("intro");
  }
  const input = (key: string, label: string, numeric = false) => (
    <Field
      textEditorTitle={numeric ? undefined : key === "compensation" ? "Ausgleich" : "Vereinbarung"}
      placeholder={numeric ? undefined : label}
      label={label}
      numberEditor={
        numeric
          ? {
              unit:
                key === "hours" || key === "makeupHours"
                  ? "h"
                  : key === "weeks"
                    ? "Wochen"
                    : key === "nights"
                      ? "Nächte"
                      : key === "makeupDays"
                        ? "Tage"
                        : undefined,
            }
          : undefined
      }
      keyboardType={numeric ? "decimal-pad" : "default"}
      value={draft[key] ?? ""}
      onChangeText={(v) => field(key, v)}
    />
  );
  const pick = (key: string, label: string, choices: Record<string, string>) => (
    <Select
      label={label}
      value={draft[key] || null}
      choices={choices}
      onChange={(v) => field(key, v)}
    />
  );
  const isQuestion = screen === "answer" || screen === "details";
  const datePicker = (
    <ProfileDateField
      value={date.split("-").reverse().join(".")}
      onChange={(v) => setDate(v.split(".").reverse().join("-"))}
      disabled={busy}
    />
  );
  const primary =
    screen === "intro"
      ? "Fragen starten"
      : !guided
        ? "Änderung speichern"
        : id === "duration" && (screen === "details" || !known)
          ? "Zum Dienstplan-Check"
          : screen === "details"
            ? "Übernehmen"
            : "Weiter";
  function advance() {
    if (screen === "intro") {
      begin();
      return;
    }
    if (screen === "answer" && (known || !guided)) {
      setScreen("details");
      return;
    }
    saveRule();
  }
  const primaryAction = {
    label: screen === "answer" && !guided ? "Weiter" : primary,
    disabled: busy || (screen === "answer" && !mode),
    onPress: advance,
  };
  const c = useRuleColors();
  const dateLabel = date.split("-").reverse().join(".");
  const step = topicStep[id];
  const hasTVoeD = !!(profile?.tariff || profile?.vkaETariff);
  const options = {
    ...topic.choices,
    ...shortAnswers[id],
    none:
      id === "rest"
        ? "Keine betriebliche Sonderregel"
        : id === "duration"
          ? "Keine Sonderregel bekannt"
          : "Keine feste Regel",
    unknown: "Weiß ich nicht",
  } as Record<string, string>;
  const compact = screen === "details" || id === "week" || Object.keys(options).length >= 5;
  const limit = mode === "limit";
  const title =
    screen === "answer"
      ? questionTitles[id]
      : limit
        ? id === "week"
          ? "Wie viele Tage pro Woche?"
          : id === "series"
            ? "Wie viele Tage am Stück?"
            : "Wie viele Nächte am Stück?"
        : id === "recovery"
          ? "Erholung nach Nächten"
          : id === "switch"
            ? "Dienstwechsel"
            : id === "duration"
              ? "Höchstdauer eines Dienstes"
              : topic.title;
  const exampleDays = Number(draft.count);
  const weekDays = exampleDays >= 1 && exampleDays <= 7 ? exampleDays : 6;
  const answers = (
    <Choices compact={compact} options={options} value={mode} onChange={changeMode} />
  );
  const changesHistory =
    allDates &&
    data.history.some((row) => {
      const previous = row.rules[id];
      if (!previous) return false;
      if (row.from !== ALL_WORKPLACE_DATES) return true;
      return !guided && !matchesDraft(previous, draft);
    });
  function show(which: Sheet) {
    if (lock.current) return;
    Keyboard.dismiss();
    setSheet({ which, draft, date, allDates });
  }
  function cancel() {
    if (!sheet || lock.current) return;
    setDraft(sheet.draft);
    setDate(sheet.date);
    setAllDates(sheet.allDates);
    setSheet(null);
  }
  function dismiss() {
    Keyboard.dismiss();
    setSheet(null);
  }
  function saveRule() {
    if (changesHistory) show("confirm");
    else void commit();
  }
  const extended = [
    "average",
    "monthly",
    "rolling",
    "recovery",
    "rest",
    "switch",
    "duration",
  ].includes(mode);
  const details = (
    <>
      {["average", "monthly", "rolling", "recovery"].includes(mode) &&
        input(
          "count",
          mode === "monthly" || mode === "rolling"
            ? "Anzahl ganzer freier Wochenenden"
            : id === "night"
              ? "Höchstens so viele Nachtdienste"
              : mode === "recovery"
                ? "Dauer der freien Zeit"
                : "Höchstens so viele Arbeitstage pro Woche im Schnitt",
          true,
        )}
      {(mode === "average" || mode === "rolling") &&
        input(
          "weeks",
          mode === "average" ? "Über wie viele Wochen?" : "Zeitraum in aufeinanderfolgenden Wochen",
          true,
        )}
      {mode === "recovery" && (
        <>
          {pick("unit", "Wie wird die freie Zeit gezählt?", {
            days: "Ganze freie Kalendertage",
            hours: "Stunden ab Dienstende",
          })}
          {input("nights", "Ab wie vielen aufeinanderfolgenden Nächten?", true)}
        </>
      )}
      {(mode === "rest" || mode === "duration") && (
        <>
          {mode === "duration" && pick("duty", "Für welche Dienste?", dutyChoices)}
          {input(
            "hours",
            mode === "rest" ? "Mindestruhezeit in Stunden" : "Höchstdauer in Stunden",
            true,
          )}
          {mode === "duration" &&
            pick("gross", "Sind die Pausen in dieser Dauer enthalten?", {
              yes: "Ja, mit Pausen",
              no: "Nein, ohne Pausen",
            })}
        </>
      )}
      {mode === "switch" && (
        <>
          {pick("from", "Vom", shiftChoices)}
          {pick("to", "Direkt zum", shiftChoices)}
        </>
      )}
      {isAgreedShortRestDraft(draft) && (
        <>
          {pick("duty", "Nach welchen Diensten gilt die Vereinbarung?", dutyChoices)}
          {pick("makeupKnown", "Kennst du die Regel zum Ausgleich?", {
            unknown: "Weiß ich nicht",
            yes: "Ja, Dauer und Frist eintragen",
          })}
          {draft.makeupKnown === "yes" ? (
            <>
              {input("makeupHours", "Ruhezeit zum Ausgleich in Stunden", true)}
              {input("makeupDays", "Frist für den Ausgleich in Tagen", true)}
            </>
          ) : (
            <Explanation text="LUNA prüft die vereinbarte Mindestdauer. Die Prüfung des Ausgleichs bleibt offen." />
          )}
        </>
      )}

      {mode === "rest" &&
        !isAgreedShortRestDraft(draft) &&
        pick("duty", "Nach welchen Diensten gilt die Regel?", dutyChoices)}
      {mode === "rest" &&
        !isAgreedShortRestDraft(draft) &&
        input("compensation", "So wird die kürzere Ruhezeit ausgeglichen (falls bekannt)")}
      {(mode === "rest" || mode === "duration") &&
        input("basis", "Wo ist das vereinbart? (falls bekannt)")}
    </>
  );
  const which = sheet?.which;
  function applySheet() {
    dismiss();
    if (which === "confirm") void commit();
    if (which === "skip") void commit(true);
    if (which === "example") {
      newAnswer(topic.example);
      setError("");
      setScreen("details");
    }
  }
  const dialog = which ? (
    <ChoiceSheet
      title={which === "basis" ? topic.backgroundTitle : sheetTitles[which]}
      close={cancel}
      action={{
        label:
          which === "confirm"
            ? "Zeiträume ersetzen"
            : which === "skip"
              ? "Später fortsetzen"
              : which === "example"
                ? "Beispiel als eigene Regel übernehmen"
                : "Fertig",
        onPress: applySheet,
      }}
    >
      {which === "answer" && answers}
      {which === "details" && details}
      {which === "source" && (
        <>
          <Choices options={sourceOptions} value={source} onChange={(v) => field("source", v)} />
          <Explanation
            text={
              source === "usual"
                ? "Das beschreibt, wie ihr in der Praxis plant."
                : "Ist die Regel bei euch verbindlich vereinbart oder beschreibt sie die übliche Planung?"
            }
          />
        </>
      )}
      {which === "date" && (
        <>
          <Choices
            value={allDates ? "all" : "date"}
            options={{ date: "Ab einem Datum", all: "Gesamter Zeitraum" }}
            onChange={(v) => setAllDates(v === "all")}
          />
          {!allDates && datePicker}
          <PeriodNote compact all={allDates} date={dateLabel} />
        </>
      )}
      {which === "anchor" && (
        <>
          <Explanation text="Wähle den Samstag eines komplett freien Wochenendes. Damit lässt sich der Rhythmus zuordnen." />
          {!!draft.anchor && (
            <ProfileDateField
              label="Freier Samstag"
              value={draft.anchor.split("-").reverse().join(".")}
              onChange={(v) => field("anchor", v.split(".").reverse().join("-"))}
              disabled={busy}
            />
          )}
          <LinkAction
            icon={CalendarDays}
            label={draft.anchor ? "Ohne Startdatum" : "Freien Samstag wählen"}
            onPress={() => {
              const d = Temporal.PlainDate.from(today);
              field(
                "anchor",
                draft.anchor ? "" : d.add({ days: (6 - d.dayOfWeek + 7) % 7 }).toString(),
              );
            }}
          />
        </>
      )}
      {which === "example" && <Explanation text={topic.sample} />}
      {which === "basis" && <RuleBackground id={id} draft={draft} hasTVoeD={hasTVoeD} />}
      {which === "confirm" && (
        <>
          <Explanation
            text={
              "„" +
              topic.title +
              "“ soll für den gesamten Zeitraum gelten. Alle anderen Regeln bleiben unverändert."
            }
          />
          <PeriodNote all date={dateLabel} />
        </>
      )}
      {which === "skip" && (
        <Explanation text="Gespeicherte Regeln bleiben erhalten. Die aktuelle Eingabe wird verworfen. Du kannst die Fragen unter „Mehr“ wieder öffnen." />
      )}
      {(which === "confirm" || which === "skip" || which === "example") && (
        <LinkAction label="Abbrechen" onPress={cancel} />
      )}
    </ChoiceSheet>
  ) : null;
  function returnToOverview() {
    setGuided(false);
    setError("");
    setScreen("overview");
  }
  const help = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ flex: 1 }}>
        <LinkAction icon={BookOpen} label="Pflegebeispiel" onPress={() => show("example")} />
      </View>
      <View style={{ backgroundColor: c.edge, width: 1, height: 26 }} />
      <View style={{ flex: 1 }}>
        <LinkAction icon={Info} label={sheetTitles.basis} onPress={() => show("basis")} />
      </View>
    </View>
  );
  return (
    <Modal
      visible
      presentationStyle="fullScreen"
      animationType="slide"
      onRequestClose={sheet ? cancel : back}
    >
      <FlowPage
        pageKey={screen + id}
        backInFooter={screen === "overview"}
        backLabel={entry === "intro" ? "Zum Dienstplan-Check" : "Zurück"}
        onBack={back}
        busy={busy}
        topic={isQuestion ? id : undefined}
        sheet={dialog}
        title={
          isQuestion ? (guided ? sections[step - 1][1] : "Regel bearbeiten") : "Dienstplan-Check"
        }
        aside={
          guided && isQuestion ? (
            <LinkAction glass label="Später" disabled={busy} onPress={() => show("skip")} />
          ) : null
        }
        footer={
          <>
            {!!error && <InlineNotice message={error} />}
            {screen !== "overview" && (
              <MainButton
                {...primaryAction}
                arrow={screen === "intro" || screen === "answer" || guided}
              />
            )}
            {screen === "intro" && (
              <LinkAction label="Meine Regeln ansehen" disabled={busy} onPress={returnToOverview} />
            )}
          </>
        }
      >
        {screen === "intro" ? (
          <Welcome start={begin} />
        ) : screen === "overview" ? (
          <>
            <RuleOverview
              data={data}
              today={today}
              onEdit={(key, from) => {
                setGuided(false);
                openRule(key, from, true);
              }}
            />
            <OverviewLink
              label="Fragen der Reihe nach durchgehen"
              onPress={() => {
                setGuided(true);
                setScreen("intro");
              }}
            />
          </>
        ) : (
          <>
            <Hint
              compact={compact}
              message={ruleHint(id, screen === "details" ? draft : undefined)}
            />
            {guided && <Progress id={id} step={step} />}
            <Headline>{title}</Headline>
            {screen === "answer" ? (
              <>
                {answers}
                {id === "week" && limit && <ExampleWeek days={weekDays} />}
              </>
            ) : (
              <>
                {limit ? (
                  <View style={{ alignItems: "flex-start" }}>
                    <View style={{ width: "100%" }}>
                      <LimitInput
                        id={id}
                        count={draft.count ?? ""}
                        change={(v) => field("count", v)}
                      />
                    </View>
                    <LinkAction
                      label="Antwort ändern"
                      icon={SlidersHorizontal}
                      onPress={() => show("answer")}
                    />
                  </View>
                ) : (
                  <RuleField
                    summary
                    label="Antwort ändern"
                    value={
                      mode === "short" ? "10 Stunden mit Ausgleich" : (options[mode] ?? topic.title)
                    }
                    icon={Pencil}
                    onPress={() => show("answer")}
                  />
                )}
                <View>
                  {mode === "alternate" && (
                    <RuleField
                      icon={CalendarDays}
                      label="Freier Samstag"
                      value={
                        draft.anchor ? draft.anchor.split("-").reverse().join(".") : "Optional"
                      }
                      onPress={() => show("anchor")}
                    />
                  )}
                  {extended && (
                    <RuleField
                      icon={SlidersHorizontal}
                      label={isAgreedShortRestDraft(draft) ? "Angaben & Ausgleich" : "Angaben"}
                      value={detailValue(draft)}
                      onPress={() => show("details")}
                    />
                  )}
                  {known && (
                    <RuleField
                      icon={FileCheck}
                      label="Verbindlichkeit"
                      value={
                        source === "agreed"
                          ? "Fest vereinbart"
                          : source === "usual"
                            ? "Übliche Planung"
                            : "Auswählen"
                      }
                      onPress={() => show("source")}
                    />
                  )}
                  <RuleField
                    icon={CalendarDays}
                    label="Gültigkeit"
                    value={allDates ? "Gesamter Zeitraum" : "Ab " + dateLabel}
                    onPress={() => show("date")}
                  />
                  <PeriodNote all={allDates} date={dateLabel} />
                </View>
              </>
            )}
            {help}
          </>
        )}
      </FlowPage>
    </Modal>
  );
}
