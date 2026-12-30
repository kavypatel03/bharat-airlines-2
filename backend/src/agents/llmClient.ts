export interface LlmExplainInput {
  title: string;
  facts: Record<string, string | number | boolean>;
  instruction?: string;
}

export interface LlmClient {
  readonly provider: 'gemini' | 'ollama' | 'template';
  explain(input: LlmExplainInput): Promise<string>;
}

export class TemplateLlmClient implements LlmClient {
  readonly provider = 'template' as const;

  async explain(input: LlmExplainInput): Promise<string> {
    const pairs = Object.entries(input.facts)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(' | ');
    return `${input.title} — ${pairs}`;
  }
}

export class GeminiLlmClient implements LlmClient {
  readonly provider = 'gemini' as const;
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = 'gemini-2.0-flash') {
    this.apiKey = apiKey;
    this.model = model;
  }

  async explain(input: LlmExplainInput): Promise<string> {
    const prompt = [
      'You are writing a short plain-English explanation for an airline Managing Director.',
      'Do NOT invent or change any numbers. Use ONLY the facts provided below.',
      `Title: ${input.title}`,
      `Facts: ${JSON.stringify(input.facts)}`,
      input.instruction ? `Note: ${input.instruction}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    if (!res.ok) throw new Error(`Gemini API failed (${res.status})`);
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || new TemplateLlmClient().explain(input);
  }
}

export class OllamaLlmClient implements LlmClient {
  readonly provider = 'ollama' as const;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(baseUrl = 'http://127.0.0.1:11434', model = 'llama3.2:3b') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.model = model;
  }

  async explain(input: LlmExplainInput): Promise<string> {
    const prompt = [
      'Explain these airline facts in 1-2 plain sentences. Never change any number.',
      `Title: ${input.title}`,
      `Facts: ${JSON.stringify(input.facts)}`,
    ].join('\n');

    const res = await fetch(`${this.baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, prompt, stream: false }),
    });
    if (!res.ok) throw new Error(`Ollama API failed (${res.status})`);
    const json = (await res.json()) as { response?: string };
    return json.response?.trim() || new TemplateLlmClient().explain(input);
  }
}

export function createLlmClient(): LlmClient {
  if (process.env.GEMINI_API_KEY) {
    return new GeminiLlmClient(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL || 'gemini-2.0-flash');
  }
  if (process.env.OLLAMA_URL) {
    return new OllamaLlmClient(process.env.OLLAMA_URL, process.env.OLLAMA_MODEL || 'llama3.2:3b');
  }
  return new TemplateLlmClient();
}
