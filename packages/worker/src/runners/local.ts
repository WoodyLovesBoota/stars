import { readFile } from "node:fs/promises";
import { UsageLimitError, type LLMRunner } from "../types";

/** OpenAI-compatible local server (Ollama, LM Studio, ...): POST {base}/chat/completions with a JSON schema. */
export function createLocalRunner(baseUrl: string, model: string, fetchImpl: typeof fetch = fetch): LLMRunner {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    name: "local",
    model: `local:${model}`,
    async run<T>(prompt: string, schemaPath: string): Promise<T> {
      const schema = JSON.parse(await readFile(schemaPath, "utf8"));
      const res = await fetchImpl(`${base}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_schema", json_schema: { name: "output", schema, strict: true } },
          temperature: 0.2,
        }),
      });
      if (res.status === 429) throw new UsageLimitError("local LLM: 429");
      if (!res.ok) throw new Error(`local LLM HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const content = body.choices?.[0]?.message?.content ?? "";
      const json = content.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
      try {
        return JSON.parse(json) as T;
      } catch {
        throw new Error(`local LLM output is not JSON: ${json.slice(0, 200)}`);
      }
    },
  };
}
