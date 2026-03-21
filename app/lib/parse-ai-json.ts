/**
 * Normalize LLM output to a JSON object: trim, strip ```json fences, parse,
 * or extract the outermost `{...}` if the model added extra text.
 */
export function parseModelJsonObject(raw: string): Record<string, unknown> {
  let s = raw.trim();
  const fence = /^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/im.exec(s);
  if (fence) {
    s = fence[1].trim();
  }

  const parseObject = (text: string): Record<string, unknown> => {
    const v = JSON.parse(text) as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return v as Record<string, unknown>;
    }
    throw new Error("JSON root must be an object.");
  };

  try {
    return parseObject(s);
  } catch (firstErr) {
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return parseObject(s.slice(start, end + 1));
      } catch {
        /* use first error below */
      }
    }
    const hint = firstErr instanceof Error ? firstErr.message : "parse error";
    throw new Error(`Could not parse AI JSON (${hint}).`);
  }
}
