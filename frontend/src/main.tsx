import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState, FormEvent } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import "./style.css";

type Conv = { id: number; title: string };
type Msg = { role: string; content: string };

async function api(path: string, method = "GET", body?: unknown, signal?: AbortSignal) {
  const t = localStorage.getItem("token");
  const r = await fetch("/api" + path, { method, signal, body: body ? JSON.stringify(body) : undefined,
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: "Bearer " + t } : {}) } });
  if (!r.ok) {
    if (r.status === 401 && t) { localStorage.clear(); location.reload(); }
    const d = (await r.json().catch(() => ({}))).detail;
    throw new Error(typeof d === "string" ? d : "Request failed. Check your details and that the backend is running.");
  }
  return r;
}
const Brand = () => <div className="brand"><img src="/logo.svg" alt="" />AySa AI</div>;

function Auth({ done }: { done: () => void }) {
  const [signup, setSignup] = useState(false), [show, setShow] = useState(false), [err, setErr] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const d = await (await api(`/auth/${signup ? "register" : "login"}`, "POST", Object.fromEntries(new FormData(e.currentTarget)))).json();
      localStorage.setItem("token", d.token); done();
    } catch (x) { setErr((x as Error).message); }
  }
  return <main className="landing">
    <section><Brand /><h1>Meet Your New Intelligent AI Companion.</h1>
      <p>Experience a smarter way to think, create, learn, and solve problems with AySa AI.</p>
      <p className="slogan">Your Intelligence. Your Imagination.</p>
<p>Developed by Ayush Kumar Routray</p></section>
    <form onSubmit={submit}>
      <h2>{signup ? "Create your account" : "Log in"}</h2>
      {signup && <input name="name" placeholder="Name" aria-label="Name" required />}
      <input name="email" type="email" placeholder="Email" aria-label="Email" required />
      <input name="password" type={show ? "text" : "password"} placeholder="Password" aria-label="Password" minLength={signup ? 8 : 1} maxLength={72} required />
      <label><input type="checkbox" checked={show} onChange={() => setShow(!show)} /> Show password</label>
      {err && <p role="alert">{err}</p>}
      <button className="primary">{signup ? "Sign up" : "Log in"}</button>
      <button type="button" onClick={() => { setSignup(!signup); setErr(""); }}>{signup ? "I have an account" : "Create an account"}</button>
    </form></main>;
}

function Dashboard({ out }: { out: () => void }) {
  const [convs, setConvs] = useState<Conv[]>([]), [id, setId] = useState<number | null>(null), [msgs, setMsgs] = useState<Msg[]>([]);
  const [models, setModels] = useState<string[]>([]), [model, setModel] = useState(""), [text, setText] = useState("");
  const [q, setQ] = useState(""), [busy, setBusy] = useState(false), [menu, setMenu] = useState(false), [err, setErr] = useState("");
  const stop = useRef<AbortController>(), end = useRef<HTMLDivElement>(null);
  const fail = (e: unknown) => setErr((e as Error).message);
  const load = () => api("/conversations").then(r => r.json()).then(setConvs).catch(fail);
  useEffect(() => { load(); api("/models").then(r => r.json()).then(m => { setModels(m); setModel(m[0] || ""); }).catch(fail); }, []);
  useEffect(() => { end.current?.scrollIntoView(); }, [msgs]);

  async function open(c: number | null) {
    if (busy) return;
    setId(c); setMenu(false); setErr(""); setMsgs([]);
    if (c) await api(`/conversations/${c}/messages`).then(r => r.json()).then(setMsgs).catch(fail);
  }
  async function send() {
    const message = text.trim();
    if (!message || busy) return;
    if (!model) return setErr("No model available. Add AI_API_KEY to backend/.env and restart.");
    setText(""); setBusy(true); setErr("");
    setMsgs(m => [...m, { role: "user", content: message }, { role: "assistant", content: "" }]);
    stop.current = new AbortController();
    try {
      const r = await api("/chat", "POST", { message, model, conversation_id: id }, stop.current.signal);
      setId(Number(r.headers.get("X-Conversation-Id")));
      const reader = r.body!.getReader(), dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const part = dec.decode(value, { stream: true });
        setMsgs(m => [...m.slice(0, -1), { role: "assistant", content: m[m.length - 1].content + part }]);
      }
    } catch (e) { if ((e as Error).name !== "AbortError") fail(e); }
    setBusy(false); load();
  }
  async function rename(c: Conv) {
    const title = prompt("Rename chat", c.title)?.trim();
    if (title) await api(`/conversations/${c.id}`, "PATCH", { title }).then(load).catch(fail);
  }
  async function remove(c: Conv) {
    if (busy || !confirm(`Delete "${c.title}"?`)) return;
    await api(`/conversations/${c.id}`, "DELETE").then(() => { if (c.id === id) open(null); load(); }).catch(fail);
  }
  return <div className="app">
    <aside className={menu ? "open" : ""}>
      <Brand /><button className="primary" onClick={() => open(null)}>New chat</button>
      <input placeholder="Search chat titles" aria-label="Search chat titles" value={q} onChange={e => setQ(e.target.value)} />
      <nav>{convs.filter(c => c.title.toLowerCase().includes(q.toLowerCase())).map(c => <div key={c.id} className={c.id === id ? "on" : ""}>
        <button onClick={() => open(c.id)}>{c.title}</button>
        <button aria-label="Rename" onClick={() => rename(c)}>✎</button><button aria-label="Delete" onClick={() => remove(c)}>✕</button></div>)}</nav>
      <small>Developed by Ayush Kumar Routray</small>
      <button onClick={out}>Log out</button>
    </aside>
    <main>
      <header><button className="menu" aria-label="Menu" onClick={() => setMenu(!menu)}>☰</button>
        <select aria-label="Model" value={model} onChange={e => setModel(e.target.value)}>
          {models.length ? models.map(m => <option key={m}>{m}</option>) : <option value="">No model configured</option>}</select></header>
      <div className="chat">
        {!msgs.length && <div className="welcome"><h2>Hello! Welcome to AySa AI.</h2><p>What would you like to explore today?</p>
          {["Explain a difficult topic", "Write professional content", "Generate Python code", "Help me with my studies", "Generate creative ideas", "Summarize text I paste"].map(p =>
            <button key={p} onClick={() => setText(p + ": ")}>{p}</button>)}</div>}
        {msgs.map((m, i) => <article key={i} className={m.role}><Markdown remarkPlugins={[gfm]}>{m.content || "Thinking…"}</Markdown>
          {m.role === "assistant" && <button onClick={() => navigator.clipboard.writeText(m.content)}>Copy</button>}</article>)}
        <div ref={end} />
      </div>
      {err && <p role="alert">{err}</p>}
      <footer><textarea rows={2} maxLength={16000} value={text} placeholder="Message AySa AI" aria-label="Message" onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        {busy ? <button className="primary" onClick={() => stop.current?.abort()}>Stop</button> : <button className="primary" onClick={send}>Send</button>}</footer>
    </main></div>;
}

function App() {
  const [authed, setAuthed] = useState(!!localStorage.getItem("token"));
  return authed ? <Dashboard out={() => { localStorage.clear(); setAuthed(false); }} /> : <Auth done={() => setAuthed(true)} />;
}
createRoot(document.getElementById("root")!).render(<App />);
