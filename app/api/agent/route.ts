import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { AGENT_RESPONSE_SCHEMA, AgentResponse } from "@/lib/agent/schema";
import { AGENT_SYSTEM_PROMPT } from "@/lib/agent/systemPrompt";

// Server-side only — ANTHROPIC_API_KEY must never appear in a NEXT_PUBLIC_ var
// or in any client component.
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export async function POST(req: NextRequest) {
  try {
    const { transcript } = await req.json();

    if (!transcript || typeof transcript !== "string") {
      return NextResponse.json({ error: "missing or invalid transcript" }, { status: 400 });
    }

    const response = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1000,
      system: AGENT_SYSTEM_PROMPT,
      messages: [{ role: "user", content: transcript }],
      tools: [
        {
          name: "emit_agent_response",
          description: "Return the structured motion plan for the robotic arm.",
          input_schema: AGENT_RESPONSE_SCHEMA as any,
        },
      ],
      tool_choice: { type: "tool", name: "emit_agent_response" }, // forces structured output, no prose
    });

    const toolUseBlock = response.content.find((b) => b.type === "tool_use");

    if (!toolUseBlock || toolUseBlock.type !== "tool_use") {
      return NextResponse.json(
        { error: "agent returned no structured output", raw: response.content },
        { status: 502 },
      );
    }

    const parsed: AgentResponse = toolUseBlock.input as AgentResponse;

    return NextResponse.json(parsed);
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "agent request failed" }, { status: 500 });
  }
}