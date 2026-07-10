import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { AGENT_RESPONSE_JSON_SCHEMA, AGENT_SYSTEM_PROMPT, AgentResponseSchema } from "@/lib/agent/schema";

// Server-only — ANTHROPIC_API_KEY never reaches the client. This route is the
// one place in the app that talks to Claude; components call it over
// fetch("/api/agent"), never the Anthropic SDK directly.
export const runtime = "nodejs";

// Phase 3B uses Claude Haiku 4.5 — the fast/cheap tier is the right fit for a
// single low-latency intent-parse per utterance (chosen over Gemini earlier).
const MODEL = "claude-haiku-4-5";

export async function POST(request: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    // Deliberately a normal JSON response, not a 500 — "the agent bonus feature
    // isn't configured yet" is an expected, recoverable state while
    // ANTHROPIC_API_KEY hasn't been supplied, not a server error.
    return NextResponse.json(
      {
        ok: false,
        reason:
          "Agent not configured — ANTHROPIC_API_KEY is not set. Add it to .env.local to enable Phase 3B.",
      },
      { status: 503 },
    );
  }

  let transcript: string;
  try {
    const body = await request.json();
    // Accept either { transcript } (agentic voice) or { instruction } (typed).
    transcript = String(body?.transcript ?? body?.instruction ?? "").trim();
  } catch {
    return NextResponse.json({ ok: false, reason: "malformed request body" }, { status: 400 });
  }

  if (!transcript) {
    return NextResponse.json({ ok: false, reason: "empty instruction" }, { status: 400 });
  }

  try {
    const client = new Anthropic({ apiKey });

    // Forced tool call = structured output. Constraining the model to emit
    // exactly this tool's input_schema is more reliable for a multi-field
    // superset shape than free-form JSON, and it can't return prose.
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: AGENT_SYSTEM_PROMPT,
      messages: [{ role: "user", content: transcript }],
      tools: [
        {
          name: "emit_motion_plan",
          description: "Return the structured, ordered motion plan for the robotic arm.",
          input_schema: AGENT_RESPONSE_JSON_SCHEMA as unknown as Anthropic.Tool.InputSchema,
        },
      ],
      tool_choice: { type: "tool", name: "emit_motion_plan" },
    });

    const toolUse = response.content.find((b) => b.type === "tool_use");
    if (!toolUse || toolUse.type !== "tool_use") {
      return NextResponse.json({ ok: false, reason: "agent returned no structured output" }, { status: 502 });
    }

    // Defense in depth: re-validate the model's tool output against Zod before
    // it reaches the client. Each individual step is ALSO re-validated (strictly)
    // and safety-gated inside dispatchCommand — this is the outer envelope check.
    const parsed = AgentResponseSchema.safeParse(toolUse.input);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, reason: `agent response failed schema validation: ${parsed.error.message}` },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true, ...parsed.data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error calling the agent";
    return NextResponse.json({ ok: false, reason: message }, { status: 502 });
  }
}
