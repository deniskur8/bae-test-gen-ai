import type { TestGenerationResult } from "@/types/test-case";

export interface ParseResult {
  data: TestGenerationResult;
  truncated: boolean;
  rawMentions: number;
}

// Pull individual test case objects out of malformed JSON when JSON.parse fails.
function salvageTestCases(jsonStr: string): TestGenerationResult | null {
  let mteSummary = "";
  let mteLabels: string[] = [];
  const summaryMatch = jsonStr.match(/"mte_summary"\s*:\s*"([^"]*)"/);
  if (summaryMatch) mteSummary = summaryMatch[1];
  const labelsMatch = jsonStr.match(/"mte_labels"\s*:\s*(\[[^\]]*\])/);
  if (labelsMatch) {
    try {
      mteLabels = JSON.parse(labelsMatch[1]);
    } catch {
      /* ignore */
    }
  }

  const testCases: Record<string, unknown>[] = [];
  const tcPattern = /\{"summary"/g;
  let match: RegExpExecArray | null;

  while ((match = tcPattern.exec(jsonStr)) !== null) {
    const tcStart = match.index;
    let depth = 0;
    let inStr = false;
    let esc = false;
    let tcEnd = -1;

    for (let i = tcStart; i < jsonStr.length; i++) {
      const ch = jsonStr[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === "\\") {
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (inStr) continue;
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          tcEnd = i;
          break;
        }
      }
    }

    if (tcEnd === -1) continue;

    const tcStr = jsonStr.slice(tcStart, tcEnd + 1);
    let tc: Record<string, unknown> | null = null;

    try {
      tc = JSON.parse(tcStr);
    } catch {
      // Object slice may have grabbed trailing ] or } from outer structures.
      // Strip them and re-close until the substring parses.
      let trimmed = tcStr;
      for (let attempt = 0; attempt < 4; attempt++) {
        if (trimmed.endsWith("]}")) {
          trimmed = trimmed.slice(0, -2);
        } else if (trimmed.endsWith("]") || trimmed.endsWith("}")) {
          trimmed = trimmed.slice(0, -1);
        } else {
          break;
        }
        let ob = 0,
          oq = 0,
          s = false,
          e = false;
        for (const c of trimmed) {
          if (e) { e = false; continue; }
          if (c === "\\") { e = true; continue; }
          if (c === '"') { s = !s; continue; }
          if (s) continue;
          if (c === "{") ob++;
          else if (c === "}") ob--;
          else if (c === "[") oq++;
          else if (c === "]") oq--;
        }
        let repaired = trimmed;
        for (let r = 0; r < oq; r++) repaired += "]";
        for (let r = 0; r < ob; r++) repaired += "}";
        try {
          tc = JSON.parse(repaired);
          break;
        } catch {
          /* keep stripping */
        }
      }
    }

    if (tc && tc.summary && tc.test_type) {
      // Model occasionally nests steps inside description — promote them.
      const desc = tc.description as Record<string, unknown> | undefined;
      if (!tc.steps && desc?.steps && Array.isArray(desc.steps)) {
        tc.steps = desc.steps;
        tc.preconditions = desc.preconditions ?? tc.preconditions;
        delete desc.steps;
        delete desc.preconditions;
      }
      if (tc.steps && Array.isArray(tc.steps)) {
        testCases.push(tc);
      }
    }
  }

  if (testCases.length === 0) return null;

  return {
    mte_summary: mteSummary,
    mte_labels: mteLabels,
    test_cases: testCases,
  } as unknown as TestGenerationResult;
}

export function parseJsonFromContent(
  content: string,
  wasTruncated = false
): ParseResult {
  let text = content.trim();

  // Strip <think>...</think> blocks; reasoning content can contain braces that
  // confuse the JSON extractor.
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  text = text.replace(/^[\s\S]*?\.\.\.done\s*thinking\.?\s*/i, "");

  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
  }

  const startIdx = text.indexOf("{");
  if (startIdx === -1) {
    throw new Error("No JSON found in model response");
  }

  let depth = 0;
  let endIdx = -1;
  let inString = false;
  let escape = false;

  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === "\\") {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  let jsonStr: string;

  if (endIdx === -1) {
    jsonStr = text.slice(startIdx);
    jsonStr = jsonStr.replace(/,\s*"[^"]*"?\s*:?\s*"?[^"]*$/, "");
    jsonStr = jsonStr.replace(/,\s*$/, "");

    let openBraces = 0;
    let openBrackets = 0;
    let inStr = false;
    let esc = false;
    for (const ch of jsonStr) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === "{") openBraces++;
      else if (ch === "}") openBraces--;
      else if (ch === "[") openBrackets++;
      else if (ch === "]") openBrackets--;
    }

    for (let i = 0; i < openBrackets; i++) jsonStr += "]";
    for (let i = 0; i < openBraces; i++) jsonStr += "}";
  } else {
    jsonStr = text.slice(startIdx, endIdx + 1);
  }

  // Always salvage from the full text — extra braces in malformed output
  // can fool the depth tracker and cut the JSON short.
  const fullText = text.slice(startIdx);

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    /* fall through to salvage */
  }

  const fullMentions = (fullText.match(/"summary"/g) || []).length;
  const parsedCount = parsed?.test_cases && Array.isArray(parsed.test_cases)
    ? (parsed.test_cases as unknown[]).length
    : 0;

  if (!parsed || parsedCount < fullMentions) {
    const salvaged = salvageTestCases(fullText);
    if (salvaged && (salvaged.test_cases?.length ?? 0) > parsedCount) {
      return { data: salvaged, truncated: wasTruncated, rawMentions: fullMentions };
    }
  }

  if (!parsed) {
    throw new Error(
      `Failed to parse model output. The model produced malformed JSON.\n\nOutput length: ${content.length} chars`
    );
  }

  if (!parsed.test_cases || !Array.isArray(parsed.test_cases)) {
    const salvaged = salvageTestCases(fullText);
    if (salvaged) {
      return { data: salvaged, truncated: wasTruncated, rawMentions: fullMentions };
    }
    throw new Error(
      `Model response is missing test_cases.\n\nParsed keys: ${Object.keys(parsed).join(", ")}\nOutput length: ${content.length} chars`
    );
  }

  for (const tc of parsed.test_cases as Record<string, unknown>[]) {
    const desc = tc.description as Record<string, unknown> | undefined;
    if (!tc.steps && desc?.steps && Array.isArray(desc.steps)) {
      tc.steps = desc.steps;
      tc.preconditions = desc.preconditions ?? tc.preconditions;
      delete desc.steps;
      delete desc.preconditions;
    }
  }

  const validCases = (parsed.test_cases as Record<string, unknown>[]).filter(
    (tc) => tc.summary && tc.test_type && tc.steps && Array.isArray(tc.steps)
  );
  parsed.test_cases = validCases;

  return {
    data: parsed as unknown as TestGenerationResult,
    truncated: wasTruncated,
    rawMentions: fullMentions,
  };
}

// Stream a chat completion via the dev-server proxy (/api/chat-completions).
// Connection params (base URL, API key, model) live on the server side.
export async function generateTestCasesStream(
  systemPrompt: string,
  ecrText: string,
  onToken: (accumulated: string) => void,
  signal?: AbortSignal
): Promise<ParseResult> {
  const fullPrompt = systemPrompt + "\n" + ecrText;

  const response = await fetch("/api/chat-completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: fullPrompt }],
      stream: true,
      temperature: 0,
      reasoning_effort: "low",
      max_tokens: 30000,
    }),
    signal,
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    let detail = "";
    try {
      const parsed = JSON.parse(body);
      if (parsed.error) {
        detail = typeof parsed.error === "string" ? parsed.error : JSON.stringify(parsed.error);
      }
    } catch {
      detail = body.slice(0, 300);
    }
    throw new Error(
      `LLM error: ${response.status}${detail ? ` — ${detail}` : ` ${response.statusText}`}`
    );
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let accumulated = "";
  let finishReason = "";
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // SSE events are separated by blank lines. Each event is one or more
    // "data: ..." lines. We only care about data lines.
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";

    for (const evt of events) {
      for (const line of evt.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const obj = JSON.parse(payload);
          const delta = obj.choices?.[0]?.delta;
          // gpt-oss models emit reasoning_content separately; ignore it for
          // output and only append the user-facing content.
          const token = delta?.content ?? "";
          if (token) {
            accumulated += token;
            onToken(accumulated);
          }
          const fr = obj.choices?.[0]?.finish_reason;
          if (fr) finishReason = fr;
        } catch {
          /* ignore malformed events */
        }
      }
    }
  }

  // Drain anything left in the buffer.
  if (buffer.trim()) {
    for (const line of buffer.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const obj = JSON.parse(payload);
        const token = obj.choices?.[0]?.delta?.content ?? "";
        if (token) {
          accumulated += token;
          onToken(accumulated);
        }
        const fr = obj.choices?.[0]?.finish_reason;
        if (fr) finishReason = fr;
      } catch {
        /* ignore */
      }
    }
  }

  if (!accumulated.trim()) {
    throw new Error(
      "Model returned an empty response. The model may have spent all tokens on reasoning — try a smaller prompt or raise max_tokens."
    );
  }

  const wasTruncated = finishReason === "length";

  return parseJsonFromContent(accumulated, wasTruncated);
}

export async function checkLlmConnection(): Promise<boolean> {
  try {
    const res = await fetch("/api/llm-info");
    return res.ok;
  } catch {
    return false;
  }
}
