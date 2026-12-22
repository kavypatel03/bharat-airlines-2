import { useState } from 'react';
import { Mic, Volume2, X, Send } from 'lucide-react';

interface AdvisorReply {
  speaker: string;
  role: string;
  text: string;
}

const ADVISORS = [
  { id: 'CFO', name: 'CFO Advisor', role: 'Finance & Cash Runway' },
  { id: 'CSO', name: 'Chief Safety Officer', role: 'SMS, Airworthiness & Compliance' },
  { id: 'COO', name: 'COO Advisor', role: 'Network, Slots & Disruptions' },
  { id: 'ENG', name: 'Head of Engineering', role: 'Maintenance & MEL Control' },
];

export function VoiceBoardroomModal({ onClose }: { onClose: () => void }) {
  const [selected, setSelected] = useState<string[]>(['CFO', 'CSO']);
  const [prompt, setPrompt] = useState('');
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState<AdvisorReply[]>([
    {
      speaker: 'Executive Assistant',
      role: 'Briefing',
      text: 'MD decides, AI only advises. Select advisors and ask by voice or text. No money, safety release, or launch approval is committed here.',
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
    u.rate = 1.0;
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

  function askBoard(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    const q = prompt.trim();
    const lower = q.toLowerCase();
    const responses: AdvisorReply[] = [{ speaker: 'Managing Director', role: 'Decision Maker', text: q }];

    for (const id of selected) {
      const adv = ADVISORS.find((a) => a.id === id);
      if (!adv) continue;
      let reply = 'I do not have verified live data for that specific assumption. Please verify inside the module tab before deciding.';
      if (id === 'CSO' && (lower.includes('launch') || lower.includes('fly') || lower.includes('aoc') || lower.includes('safety'))) {
        reply = 'Safety always overrides schedule. Verify all 8 mandatory AOC readiness items with unexpired evidence and confirm zero open NO_GO defects before launch.';
      } else if (id === 'CFO' && (lower.includes('cash') || lower.includes('cost') || lower.includes('revenue') || lower.includes('ledger'))) {
        reply = 'Check the Double-Entry Trial Balance: keep ticket cash in Deferred Ticket Revenue (2100) until flown. Only you can authorize loans or POs above limit.';
      } else if (id === 'COO' && (lower.includes('route') || lower.includes('slot') || lower.includes('delay'))) {
        reply = 'Confirm both airport slots and bilateral traffic rights before opening any international route. Use the Disruption Recovery Centre to preserve legal passenger duties.';
      } else if (id === 'ENG' && (lower.includes('plane') || lower.includes('defect') || lower.includes('mel') || lower.includes('check'))) {
        reply = 'Only a licensed AME may sign a maintenance release-to-service. Never invent MEL/CDL relief without an operator-approved reference document.';
      }
      responses.push({ speaker: adv.name, role: adv.role, text: reply });
    }

    setTranscript((prev) => [...prev, ...responses]);
    if (responses.length > 1) speakText(responses[1].text);
    setPrompt('');
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Voice boardroom with AI advisors"
      style={{ position: 'fixed', inset: 0, background: 'rgba(20,4,17,0.78)', zIndex: 120, display: 'grid', placeItems: 'center', padding: 16 }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 740, maxHeight: '90vh', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: 26 }}>Voice Boardroom (Advisory Only)</h2>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              Free browser Web Speech API · MD keeps final click approval on all major actions.
            </p>
          </div>
          <button onClick={onClose} className="btn-outline" aria-label="Close boardroom">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {ADVISORS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => toggleAdvisor(a.id)}
              className={selected.includes(a.id) ? 'btn-primary' : 'btn-outline'}
              style={{ fontSize: 12, padding: '6px 10px' }}
            >
              {a.name}
            </button>
          ))}
        </div>

        <div style={{ flex: 1, minHeight: 220, maxHeight: 340, overflowY: 'auto', display: 'grid', gap: 8, padding: 12, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)' }}>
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

        <form onSubmit={askBoard} style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-outline" onClick={startVoiceInput} title="Speak your question">
            <Mic size={16} color={listening ? '#8F2438' : undefined} />
          </button>
          <input
            className="input"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about AOC launch, safety defects, cash/ledger, or slots..."
          />
          <button type="submit" className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Send size={14} /> Ask
          </button>
        </form>
      </div>
    </div>
  );
}
