"use client";
import { useId, useRef, useState } from "react";
import type { Locale } from "@/lib/types";
import { EYEBROW } from "@/components/record/parts";
import { api, errText, LenderPage, Notice, PageTitle, type Session } from "./common";
import { t } from "./deps";
import { useConversation } from "@/components/ai/session";
import { ai } from "@/lib/lyzr/strings";

/** /api/ai/ask citations: plain strings or { title, url?, section? } (W4 decides; both render). */
type Citation = string | { title?: string; source?: string; url?: string; section?: string };
type Msg = { id: number; role: "user" | "ai"; text: string; citations?: Citation[] } | { id: number; role: "error"; text: string };

const SUGGESTED = ["q.rbiAssay", "q.ltv", "q.abstain", "q.range"];

export function Ask() {
  return <LenderPage>{(s, locale) => <AskBody session={s} locale={locale} />}</LenderPage>;
}

function AskBody({ session, locale }: { session: Session; locale: Locale }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  // One Lyzr session per conversation; the server ties it to this operator.
  const [conversationId, resetConversation] = useConversation(`ask.${session.operator.id}`);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const inputId = useId();
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.ask.${k}`, p);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setText("");
    setBusy(true);
    setMsgs((m) => [...m, { id: m.length, role: "user", text: q }]);
    try {
      const r = await api<{ answer: string; citations?: Citation[] }>("/api/ai/ask", session.token, { question: q, locale, conversationId });
      setMsgs((m) => [...m, { id: m.length, role: "ai", text: r.answer, citations: r.citations ?? [] }]);
    } catch (e) {
      setMsgs((m) => [...m, { id: m.length, role: "error", text: L("error", { error: errText(e) }) }]);
    }
    setBusy(false);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }));
  }

  return (
    <div className="max-w-2xl">
      <PageTitle title={L("title")} sub={L("sub")} />
      <ol className="space-y-4" aria-live="polite">
        {msgs.map((m) =>
          m.role === "user" ? (
            <li key={m.id} className="ml-auto w-fit max-w-[85%] rounded-md border-2 border-ink bg-sand px-4 py-2">
              <span className="sr-only">{L("you")}: </span>
              {m.text}
            </li>
          ) : m.role === "error" ? (
            <li key={m.id}>
              <Notice tone="bad">{m.text}</Notice>
            </li>
          ) : (
            <li key={m.id} className="card p-4">
              <p className="mb-2 inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-sand px-2.5 py-0.5 text-sm font-semibold">
                <span aria-hidden>◇</span>
                {L("note")}
              </p>
              <p className="whitespace-pre-line">{m.text}</p>
              <div className="mt-3 border-t-[1.5px] border-ink/25 pt-2">
                <p className="text-sm font-semibold text-ink-2">{L("sources")}</p>
                {m.citations && m.citations.length > 0 ? (
                  <ol className="mt-1 list-decimal space-y-1 pl-6">
                    {m.citations.map((c, i) => (
                      <li key={i} className="[overflow-wrap:anywhere]">{typeof c === "string" ? c : <CitationLine c={c} />}</li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-1 font-semibold">{L("noSources")}</p>
                )}
              </div>
            </li>
          ),
        )}
        {busy && <li className="font-semibold">{L("thinking")}</li>}
      </ol>

      {msgs.length === 0 && (
        <section className="mb-5">
          <h2 className={`mb-2 ${EYEBROW}`}>{L("suggest")}</h2>
          <ul className="flex flex-col gap-2">
            {SUGGESTED.map((k) => (
              <li key={k}>
                <button type="button" className="min-h-12 w-full rounded-md border-2 border-ink bg-cream px-4 py-2 text-left font-semibold" onClick={() => ask(L(k))}>
                  {L(k)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form
        ref={formRef}
        className="mt-5 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          {L("placeholder")}
        </label>
        <textarea
          id={inputId}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(text);
            }
          }}
          placeholder={L("placeholder")}
          className="min-h-14 flex-1 rounded-md border-2 border-ink bg-cream px-3 py-2"
        />
        <button type="submit" className="btn" disabled={busy || !text.trim()}>
          {L("send")}
        </button>
      </form>
      {msgs.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <p className="text-sm text-ink-2 sm:flex-1">{ai(locale, "ask.followup")}</p>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => {
              resetConversation();
              setMsgs([]);
            }}
          >
            {ai(locale, "ask.new")}
          </button>
        </div>
      )}
    </div>
  );
}

function CitationLine({ c }: { c: Exclude<Citation, string> }) {
  const label = [c.title ?? c.source, c.section].filter(Boolean).join(" · ") || c.url;
  return c.url ? (
    <a href={c.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
      {label}
    </a>
  ) : (
    <>{label}</>
  );
}
