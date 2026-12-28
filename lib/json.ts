/** Parses a model's JSON, tolerating a code fence or text around the object */
export function parseJson<T>(text: string): T {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)?.[1] ?? trimmed;
  try {
    return JSON.parse(fenced) as T;
  } catch {
    const start = fenced.indexOf('{');
    const end = fenced.lastIndexOf('}');
    if (start !== -1 && end > start) return JSON.parse(fenced.slice(start, end + 1)) as T;
    throw new Error('The model did not answer with JSON');
  }
}
