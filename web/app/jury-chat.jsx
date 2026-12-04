"use client";

import { useEffect, useRef, useState } from "react";

const MAX_QUESTIONS = 10;
const CONTEXT_QUESTIONS = 4; // the model sees only the last 4 questions (the current one included)
const STORAGE_KEY = "lina:jury-chat";
const REPO = "https://github.com/arnml/lina-hacklab-d8";
const SUGGESTIONS = [
  "Como vocês evitam emissão duplicada?",
  "O que é real e o que é simulado?",
  "Como a IA foi usada no projeto?",
];
/** Plain text only: drop stray Markdown and extra blank lines. */
const tidy = text => text.replace(/\*\*|^#+\s*/gm, "").replace(/\n{3,}/g, "\n\n").replace(/\n\n(?=- )/g, "\n");
const FALLBACK = "Não consegui responder agora. As provas e a arquitetura estão no README do repositório.";

/** Answered exchanges only (failed ones are skipped), trimmed to the last questions, plus the new question. */
function contextWindow(messages, question) {
  const pairs = [];
  for (let i = 0; i + 1 < messages.length; i += 2) {
    const [q, a] = [messages[i], messages[i + 1]];
    if (q.role === "user" && a.role === "assistant" && !a.error && !a.pending) pairs.push({ role: "user", content: q.content }, { role: "assistant", content: a.content });
  }
  return [...pairs.slice(-(CONTEXT_QUESTIONS - 1) * 2), { role: "user", content: question }];
}

/** Floating chat, outside the phone frame, for judges to ask how Lina was built. Ten questions per visitor. */
export function JuryChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const log = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(saved)) setMessages(saved.filter(m => m && !m.pending));
    } catch { /* start fresh */ }
  }, []);
  useEffect(() => {
    if (!busy) localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);
  useEffect(() => {
    if (!open) return undefined;
    input.current?.focus();
    const onKey = event => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const asked = messages.filter(m => m.role === "user").length;
  const left = MAX_QUESTIONS - asked;

  async function ask(question) {
    const text = question.trim().slice(0, 300);
    if (!text || busy || left <= 0) return;
    const history = [...messages, { role: "user", content: text }];
    setMessages([...history, { role: "assistant", content: "", pending: true }]);
    setDraft("");
    setBusy(true);
    let answer = "";
    try {
      const response = await fetch("/api/jury", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: contextWindow(messages, text) }),
      });
      if (!response.ok || !response.body) throw new Error("unavailable");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        setMessages([...history, { role: "assistant", content: answer, pending: true }]);
      }
      if (!answer.trim()) throw new Error("empty");
      setMessages([...history, { role: "assistant", content: answer.trim().slice(0, 1500) }]);
    } catch {
      setMessages([...history, { role: "assistant", content: FALLBACK, error: true }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`jury ${open ? "jury-open" : ""}`}>
      {open && (
        <section className="jury-panel" role="dialog" aria-label="Pergunte como a Lina foi feita">
          <header className="jury-head">
            <span className="jury-avatar" aria-hidden="true"><img src="/lina-ola.png" alt="" /></span>
            <div>
              <strong>Bastidores da Lina</strong>
              <small>Para a banca · respostas com IA</small>
            </div>
            <button type="button" className="jury-close" aria-label="Fechar chat" onClick={() => setOpen(false)}>×</button>
          </header>

          <div className="jury-log" ref={log} aria-live="polite">
            <p className="jury-msg jury-bot">Oi! Pergunte sobre arquitetura, provas, o que é simulado ou o uso de IA. Você tem {MAX_QUESTIONS} perguntas.</p>
            {messages.map((m, i) => (
              <p key={i} className={`jury-msg ${m.role === "user" ? "jury-user" : "jury-bot"} ${m.error ? "jury-error" : ""}`}>
                {m.pending && !m.content ? <span className="jury-typing" aria-label="Escrevendo"><i /><i /><i /></span> : tidy(m.content)}
              </p>
            ))}
            {asked === 0 && (
              <div className="jury-suggestions">
                {SUGGESTIONS.map(s => <button type="button" key={s} onClick={() => ask(s)}>{s}</button>)}
              </div>
            )}
          </div>

          {left > 0 ? (
            <form className="jury-form" onSubmit={e => { e.preventDefault(); ask(draft); }}>
              <input ref={input} value={draft} maxLength={300} disabled={busy} placeholder="Sua pergunta…" aria-label="Sua pergunta" onChange={e => setDraft(e.target.value)} />
              <button type="submit" disabled={busy || !draft.trim()} aria-label="Enviar">↑</button>
            </form>
          ) : (
            <a className="jury-repo" href={REPO} target="_blank" rel="noreferrer">Veja o código e as provas no GitHub →</a>
          )}
          <p className="jury-count">{left > 0 && <a href={REPO} target="_blank" rel="noreferrer">Código no GitHub ↗</a>}<span>{left > 0 ? `${asked} de ${MAX_QUESTIONS} perguntas` : `Você usou as ${MAX_QUESTIONS} perguntas`}</span></p>
        </section>
      )}
      <button type="button" className="jury-launcher" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <span className="jury-launcher-icon" aria-hidden="true"><img src="/lina-ola.png" alt="" /></span>
        <span className="jury-launcher-copy"><strong>Como foi feito?</strong><small>Pergunte à IA · para a banca</small></span>
      </button>
    </div>
  );
}
