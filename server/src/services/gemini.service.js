import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 30_000;

export const aiEnabled = () => Boolean(env.ai.geminiKey);
export const aiModel = () => env.ai.geminiModel;

/**
 * One request to Gemini's generateContent REST endpoint. Returns the text.
 * Errors become friendly API errors: the caller never sees Google's raw message.
 */
export async function generate({ system, prompt, maxTokens = 700 }) {
  if (!aiEnabled()) throw new ApiError(503, 'AI_DISABLED', 'AI summaries are turned off on this server.');
  let res;
  try {
    res = await fetch(`${API}/${encodeURIComponent(env.ai.geminiModel)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.ai.geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error('Gemini request failed:', err.message);
    throw new ApiError(503, 'AI_UNAVAILABLE', 'The AI service could not be reached. Please try again later.');
  }

  const json = await res.json().catch(() => null);
  if (res.status === 429) throw new ApiError(429, 'AI_BUSY', 'The AI service has reached its limit for now. Please try again later.');
  if (!res.ok) {
    console.error(`Gemini error ${res.status}:`, json?.error?.message);
    throw new ApiError(503, 'AI_UNAVAILABLE', 'The AI service returned an error. Please try again later.');
  }
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
  if (!text) throw new ApiError(503, 'AI_UNAVAILABLE', 'The AI service returned no summary. Please try again.');
  return text;
}
