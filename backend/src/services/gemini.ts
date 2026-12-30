const topics = {
  totals: 'the difference between total income and expenses in a recent sample',
  affordability: 'why recent cash flow alone cannot establish purchase affordability',
  upcoming: 'why a historical ledger cannot predict bills without scheduled entries',
  compare: 'why matching date ranges matter when comparing expenses',
  breakdown: 'how reviewing spending by category helps interpret totals',
  draft: 'why reviewing an entry before saving matters',
  search: 'how date and category filters help locate a transaction',
};

export async function explainTopic(intent: string, key = process.env.GEMINI_API_KEY, request = fetch) {
  if (!key || !Object.hasOwn(topics, intent)) return null;
  const model = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
  if (!/^gemini-[a-z0-9.-]+$/.test(model)) return null;
  // No free text, amounts, identifiers or ledger data cross this boundary.
  const prompt = 'In plain English, explain ' + topics[intent as keyof typeof topics] +
    '. Use at most two short sentences. General education only. No figures, links, markdown, personalized advice or claims about user data.';
  try {
    const response = await request('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 512 },
      }),
    });
    if (!response.ok) return null;
    const result = await response.json();
    const candidate = result.candidates?.[0];
    if (candidate?.finishReason !== 'STOP') return null;
    const text = candidate.content?.parts?.find((p: { thought?: boolean }) => !p.thought)?.text?.trim();
    return typeof text === 'string' && text.length > 0 && text.length <= 480 &&
      !/[0-9<>]|https?:|www\./i.test(text) ? text : null;
  } catch {
    return null;
  }
}
