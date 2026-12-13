function completionsUrl(base) {
  const trimmed = String(base || '').replace(/\/$/, '');
  if (!trimmed) return '';
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

async function complete(messages) {
  const base = process.env.LLM_BASE_URL || '';
  const key = process.env.LLM_API_KEY || '';
  const model = process.env.LLM_MODEL || '';
  if (!String(base).trim() || !String(key).trim() || !String(model).trim()) {
    const error = new Error('LLM не настроен');
    error.code = 'llm_not_configured';
    throw error;
  }
  const res = await fetch(completionsUrl(base), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 280,
      messages
    }),
    signal: AbortSignal.timeout(12000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.error && data.error.message ? data.error.message : `LLM ${res.status}`;
    throw new Error(message);
  }
  return String(data.choices?.[0]?.message?.content || '').trim();
}

module.exports = { complete, completionsUrl };
