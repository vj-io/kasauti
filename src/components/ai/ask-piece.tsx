"use client";
// "Ask about this piece": a short conversation with Kasauti's policy agent about one record, for
// lender roles. The server adds the record's facts (never the shop or customer) and holds the
// answer to numbers from the record or a cited source; follow-ups share one conversation.
import { useId, useState } from "react";
import { Card } from "@/components/ui";
import { t } from "@/lib/i18n";
import { ai } from "@/lib/lyzr/strings";
import type { Locale } from "@/lib/types";
import { postJson, useConversation, useLenderSession, type LenderSession } from "./session";

type Msg = { id: number; role: "user" | "ai" | "error"; text: string; citations?: string[]; guarded?: boolean };
const SUGGESTED = ["ask.piece.q.lend", "ask.piece.q.ltv", "ask.piece.q.release"];

export function AskAboutPiece({ recordId, session, locale }: { recordId: string; session: LenderSession; locale: Locale }) {
  const [conversationId, resetConversation] = useConversation(`piece.${recordId}`);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const inputId = useId();

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setText("");
    setBusy(true);
    setMsgs((m) => [...m, { id: m.length, role: "user", text: q }]);
    try {
      const r = await postJson<{ answer: string; citations?: string[]; source?: string }>("/api/ai/ask", session.token, { question: q, locale, recordId, conversationId });
      setMsgs((m) => [...m, { id: m.length, role: "ai", text: r.answer, citations: r.citations ?? [], guarded: r.source === "guard" }]);
    } catch (e) {
      setMsgs((m) => [...m, { id: m.length, role: "error", text: t(locale, "lender.ask.error", { error: (e as Error).message }) }]);
    }
    setBusy(false);
  }

  function restart() {
    resetConversation();
    setMsgs([]);
  }

  return (
    <Card className="print:hidden">
      <section aria-labelledby={`${inputId}-h`} data-ai="ask-piece">
        <h2 id={`${inputId}-h`} className="text-xl font-bold">
          {ai(locale, "ask.piece.title")}
        </h2>
        <p className="mt-1 text-ink-2">{ai(locale, "ask.piece.sub")}</p>
        <ol className="mt-3 space-y-3" aria-live="polite">
          {msgs.map((m) =>
            m.role === "user" ? (
              <li key={m.id} className="ml-auto w-fit max-w-[90%] rounded-md border-2 border-ink bg-sand px-3 py-2 [overflow-wrap:anywhere]">
                <span className="sr-only">{t(locale, "lender.ask.you")}: </span>
                {m.text}
              </li>
            ) : m.role === "error" ? (
              <li key={m.id} role="alert" className="rounded-sm border-2 border-ink bg-notgold-tint p-3 font-semibold">
                {m.text}
              </li>
            ) : (
              <li key={m.id} className={`rounded-md border-2 border-ink p-3 ${m.guarded ? "bg-abstain-tint" : "bg-cream"}`}>
                <p className="mb-1 text-sm font-semibold text-ink-2">
                  <span aria-hidden>◇ </span>
                  {t(locale, "lender.ask.note")}
                </p>
                <p className="whitespace-pre-line [overflow-wrap:anywhere]">{m.text}</p>
                {m.citations && m.citations.length > 0 ? (
                  <ol className="mt-2 list-decimal space-y-1 border-t-[1.5px] border-ink/25 pt-2 pl-6 text-sm">
                    {m.citations.map((c, i) => (
                      <li key={i} className="[overflow-wrap:anywhere]">
                        {/^https?:\/\//.test(c) ? (
                          <a href={c} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                            {c}
                          </a>
                        ) : (
                          c
                        )}
                      </li>
                    ))}
                  </ol>
                ) : (
                  !m.guarded && <p className="mt-2 text-sm font-semibold">{t(locale, "lender.ask.noSources")}</p>
                )}
              </li>
            ),
          )}
          {busy && <li className="font-semibold">{t(locale, "lender.ask.thinking")}</li>}
        </ol>
        {msgs.length === 0 ? (
          <ul className="mt-3 flex flex-col gap-2">
            {SUGGESTED.map((k) => (
              <li key={k}>
                <button type="button" className="min-h-12 w-full rounded-md border-2 border-ink bg-cream px-3 py-2 text-left font-semibold" onClick={() => ask(ai(locale, k))} disabled={busy}>
                  {ai(locale, k)}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-2">{ai(locale, "ask.followup")}</p>
        )}
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
        >
          <label htmlFor={inputId} className="sr-only">
            {t(locale, "lender.ask.placeholder")}
          </label>
          <textarea
            id={inputId}
            rows={2}
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(text);
              }
            }}
            placeholder={t(locale, "lender.ask.placeholder")}
            className="min-h-14 w-full rounded-md border-2 border-ink bg-cream px-3 py-2"
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn flex-1" disabled={busy || !text.trim()}>
              {t(locale, "lender.ask.send")}
            </button>
            {msgs.length > 0 && (
              <button type="button" className="btn btn-secondary flex-1" onClick={restart} disabled={busy}>
                {ai(locale, "ask.new")}
              </button>
            )}
          </div>
        </form>
      </section>
    </Card>
  );
}

/** The box on the public record page: shown only when this phone holds a lender (appraiser or risk) profile. */
export function AskAboutPieceIfLender({ recordId, locale }: { recordId: string; locale: Locale }) {
  const session = useLenderSession();
  return session ? <AskAboutPiece recordId={recordId} session={session} locale={locale} /> : null;
}
