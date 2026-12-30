import { useState } from 'react';
import { Mic, Volume2, X, Send, CheckCircle2, AlertTriangle } from 'lucide-react';

interface AdvisorReply {
  speaker: string;
  role: string;
  text: string;
}

interface PlanCard {
  planId: string;
  actionType: string;
  summary: string;
  steps: string[];
  warnings: string[];
  costINR: number;
  requiresConfirmation: boolean;
}

const ADVISORS = [
  { id: 'CFO', name: 'CFO' },
  { id: 'COO', name: 'COO' },
  { id: 'CSO', name: 'Safety (CSO)' },
  { id: 'CHRO', name: 'CHRO' },
  { id: 'CCO', name: 'CCO' },
  { id: 'BANK', name: 'Bank' },
];

export function VoiceBoardroomModal({
  onClose,
  apiFetch,
}: {
  onClose: () => void;
  apiFetch?: <T>(path: string, init?: RequestInit) => Promise<T>;
}) {
  const [selected, setSelected] = useState<string[]>(['CFO', 'CSO']);
  const [mode, setMode] = useState<'assistant' | 'meeting'>('assistant');
  const [prompt, setPrompt] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<PlanCard | null>(null);
  const [transcript, setTranscript] = useState<AdvisorReply[]>([
    {
      speaker: 'Executive Assistant',
      role: 'Live DB-Connected',
      text: 'I check live fleet, routes, crew, cash, and inbox before proposing any action. Nothing executes until you click Confirm.',
    },
  ]);

  function toggleAdvisor(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function speakText(text: string) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-IN';
    window.speechSynthesis.speak(u);
  }

  function startVoiceInput() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setTranscript((t) => [...t, { speaker: 'System', role: 'Notice', text: 'Browser speech recognition is unavailable here. Use text input below.' }]);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const spoken = event.results?.[0]?.[0]?.transcript || '';
      setPrompt(spoken);
    };
    rec.start();
  }

  async function loadBriefing() {
    if (!apiFetch) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ data: { spokenText: string } }>('/assistant/briefing');
      setTranscript((prev) => [...prev, { speaker: 'Login Briefing', role: 'Live Data', text: res.data.spokenText }]);
      speakText(res.data.spokenText);
    } catch (err) {
      setTranscript((prev) => [...prev, { speaker: 'System', role: 'Error', text: (err as Error).message }]);
    } finally {
      setBusy(false);
    }
  }

  async function confirmPlan() {
    if (!apiFetch || !pendingPlan) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ data: { executionResult: string } }>('/assistant/confirm', {
        method: 'POST',
        body: JSON.stringify({ planId: pendingPlan.planId }),
      });
      setTranscript((prev) => [
        ...prev,
        { speaker: 'Workflow Executed', role: pendingPlan.planId, text: res.data.executionResult },
      ]);
      setPendingPlan(null);
    } catch (err) {
      setTranscript((prev) => [...prev, { speaker: 'System', role: 'Error', text: (err as Error).message }]);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || !apiFetch) return;
    const q = prompt.trim();
    setPrompt('');
    setBusy(true);
    setTranscript((prev) => [...prev, { speaker: 'Managing Director', role: 'Input', text: q }]);

    try {
      if (mode === 'meeting') {
        const res = await apiFetch<{ data: { statements: Array<{ speaker: string; role: string; view: string }> } }>('/assistant/meeting', {
          method: 'POST',
          body: JSON.stringify({ topic: q, attendees: selected }),
        });
        setTranscript((prev) => [
          ...prev,
          ...res.data.statements.map((s) => ({ speaker: s.speaker, role: s.role, text: s.view })),
        ]);
      } else {
        const res = await apiFetch<{ data: { reply: string; toolsUsed: string[]; plan?: PlanCard } }>('/assistant/chat', {
          method: 'POST',
          body: JSON.stringify({ message: q }),
        });
        setTranscript((prev) => [
          ...prev,
          { speaker: 'Executive Assistant', role: res.data.toolsUsed.join(', ') || 'Advisory', text: res.data.reply },
        ]);
        if (res.data.plan) {
          setPendingPlan(res.data.plan);
          speakText(res.data.reply);
        }
      }
    } catch (err) {
      setTranscript((prev) => [...prev, { speaker: 'System', role: 'Error', text: (err as Error).message }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Executive Assistant and Voice Boardroom"
      style={{ position: 'fixed', inset: 0, background: 'rgba(14,20,24,0.82)', zIndex: 120, display: 'grid', placeItems: 'center', padding: 16 }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 780, maxHeight: '92vh', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: 22 }}>AI Executive Assistant &amp; Boardroom</h2>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              Check → Warn → Ask → Confirm → Act. All numbers read live from MongoDB.
            </p>
          </div>
          <button onClick={onClose} className="btn-outline" aria-label="Close assistant">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className={mode === 'assistant' ? 'btn-primary' : 'btn-outline'} style={{ fontSize: 12, padding: '5px 12px' }} onClick={() => setMode('assistant')}>
            Assistant Chat
          </button>
          <button type="button" className={mode === 'meeting' ? 'btn-primary' : 'btn-outline'} style={{ fontSize: 12, padding: '5px 12px' }} onClick={() => setMode('meeting')}>
            Board Meeting
          </button>
          <button type="button" className="btn-outline" style={{ fontSize: 12, padding: '5px 12px' }} disabled={busy} onClick={() => void loadBriefing()}>
            <Volume2 size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
            Listen to Briefing
          </button>
        </div>

        {mode === 'meeting' && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {ADVISORS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleAdvisor(a.id)}
                className={selected.includes(a.id) ? 'btn-primary' : 'btn-outline'}
                style={{ fontSize: 11, padding: '4px 10px' }}
              >
                {a.name}
              </button>
            ))}
          </div>
        )}

        <div style={{ flex: 1, minHeight: 200, maxHeight: 300, overflowY: 'auto', display: 'grid', gap: 8, padding: 12, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
          {transcript.map((m, i) => (
            <div key={i} style={{ padding: 10, borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                <strong>{m.speaker} · {m.role}</strong>
                {m.speaker !== 'Managing Director' && (
                  <button
                    type="button"
                    onClick={() => speakText(m.text)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C9A24B' }}
                    aria-label={`Read ${m.speaker} message aloud`}
                  >
                    <Volume2 size={14} />
                  </button>
                )}
              </div>
              <div style={{ fontSize: 13 }}>{m.text}</div>
            </div>
          ))}
        </div>

        {pendingPlan && (
          <div style={{ padding: 12, borderRadius: 10, background: 'rgba(156,107,25,0.12)', border: '1px solid #9C6B19', display: 'grid', gap: 6, fontSize: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong><AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Plan awaiting confirmation: {pendingPlan.planId}</strong>
              {pendingPlan.costINR > 0 && <span>Est. cost: <strong>₹{pendingPlan.costINR.toLocaleString('en-IN')}</strong></span>}
            </div>
            <div>{pendingPlan.summary}</div>
            {pendingPlan.warnings.length > 0 && (
              <ul style={{ margin: '2px 0 0 18px', color: 'var(--warning)' }}>
                {pendingPlan.warnings.map((w, idx) => <li key={idx}>{w}</li>)}
              </ul>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button type="button" className="btn-primary" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy} onClick={() => void confirmPlan()}>
                <CheckCircle2 size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} /> Confirm &amp; Execute
              </button>
              <button type="button" className="btn-outline" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setPendingPlan(null)}>
                Cancel Plan
              </button>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-outline" onClick={startVoiceInput} title="Speak your instruction">
            <Mic size={16} color={listening ? '#8F2438' : undefined} />
          </button>
          <input
            className="input"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              mode === 'meeting'
                ? 'Meeting topic (e.g. Q1 fleet expansion)...'
                : 'Try: "start Dubai to Singapore via Mumbai", "what is waiting for me", or "stop all routine flights"...'
            }
          />
          <button type="submit" disabled={busy} className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Send size={14} /> Send
          </button>
        </form>
      </div>
    </div>
  );
}
