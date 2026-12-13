export function parseModelJson<T>(content: string): T {
  let trimmed = content.trim();
  // Strip reasoning blocks some providers inline into content.
  trimmed = trimmed.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  let jsonText = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(jsonText) as T;
  } catch {
    // Extract the first balanced {...} object from surrounding prose.
    const start = jsonText.indexOf('{');
    if (start >= 0) {
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let i = start; i < jsonText.length; i++) {
        const ch = jsonText[i];
        if (inString) {
          if (escaped) escaped = false;
          else if (ch === '\\') escaped = true;
          else if (ch === '"') inString = false;
          continue;
        }
        if (ch === '"') inString = true;
        else if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            jsonText = jsonText.slice(start, i + 1);
            return JSON.parse(jsonText) as T;
          }
        }
      }
    }
    throw new Error('Model response is not valid JSON');
  }
}
