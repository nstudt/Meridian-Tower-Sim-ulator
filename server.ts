import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: "1mb" }));

const PORT = Number(process.env.PORT) || 3000;
// Ultra-efficient Flash Lite model with minimal thinking for optional cloud fallback
const MODEL_NAME = "gemini-3.5-flash-lite";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

interface CompactAgentPayload {
  id: string;
  name: string;
  gender?: string;
  stage?: string;
  role: string;
  cr: number;
  fl: number;
  topTrait: string;
  note?: string;
}

interface ConverseRequestBody {
  compactWorld: string;
  trigger: string;
  participants: CompactAgentPayload[];
}

interface DeliberateRequestBody {
  compactWorld: string;
  purpose: "drop_point" | "governance" | "planning" | "election";
  dropItems?: string;
  participants: CompactAgentPayload[];
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY")) {
    return {
      status: 503,
      message: "Gemini API key is missing. Switch to Local WebGPU or Offline mode, or configure GEMINI_API_KEY in Secrets.",
    };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Gemini API key was rejected. Check your key in Settings > Secrets.",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Gemini API rate limit reached. Switch to Local WebGPU (zero API cost) or try again shortly.",
    };
  }
  return {
    status: 502,
    message: `Gemini request failed: ${raw.slice(0, 180)}`,
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, model: MODEL_NAME, configured: Boolean(process.env.GEMINI_API_KEY) });
});

app.post("/api/agents/converse", async (req, res) => {
  try {
    const body = req.body as ConverseRequestBody;
    if (!body || !Array.isArray(body.participants) || body.participants.length === 0) {
      res.status(400).json({ error: "At least one participant is required." });
      return;
    }

    const ai = getGeminiClient();
    const roster = body.participants
      .slice(0, 3)
      .map(
        (p) =>
          `${p.id}|${p.name}|${p.gender ?? ""}|${p.role}|${p.fl === 0 ? "B1" : `F${p.fl}`}|₡${Math.round(p.cr)}|${p.topTrait}${p.note ? `|"${p.note.slice(0, 48)}"` : ""}`
      )
      .join("\n");

    const prompt = `World:${body.compactWorld}\nEvent:${body.trigger.slice(0, 160)}\nSpeakers:\n${roster}\nReturn 2 brief in-character lines (<110 chars each).`;
    const sys = "Concise in-character dialogue for Meridian Tower residents. Valid JSON only.";

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction: sys,
      generation_config: {
        thinking_level: "minimal",
      },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            messages: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  agentId: { type: "string" },
                  channel: { type: "string", enum: ["trade", "social", "civic", "event"] },
                  text: { type: "string" },
                },
                required: ["agentId", "channel", "text"],
              },
            },
          },
          required: ["messages"],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{"messages":[]}';
    const parsed = JSON.parse(rawText) as {
      messages: Array<{ agentId: string; channel: string; text: string }>;
    };

    const promptTokens = estimateTokens(sys + prompt);
    const completionTokens = estimateTokens(rawText);

    res.json({
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      usage: { promptTokens, completionTokens },
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post("/api/agents/deliberate", async (req, res) => {
  try {
    const body = req.body as DeliberateRequestBody;
    if (!body || !Array.isArray(body.participants) || body.participants.length === 0) {
      res.status(400).json({ error: "Council participants are required." });
      return;
    }

    const ai = getGeminiClient();
    const roster = body.participants
      .slice(0, 4)
      .map(
        (p) =>
          `${p.id}|${p.name}|${p.role}|₡${Math.round(p.cr)}|${p.topTrait}${p.note ? `|"${p.note.slice(0, 40)}"` : ""}`
      )
      .join("\n");

    const prompt =
      body.purpose === "drop_point"
        ? `World:${body.compactWorld}\nDrop:${body.dropItems ?? "supplies"}\nDelegates:\n${roster}\nPick distribution policy, 1-sentence ruling, and 2 short quotes (<110 chars).`
        : body.purpose === "planning"
          ? `World:${body.compactWorld}\nCouncil:\n${roster}\nPrioritize next tower construction project given kW headroom & housing. Return 1-sentence build order summary and 2 short quotes (<110 chars).`
          : body.purpose === "election"
            ? `World:${body.compactWorld}\nElected Council:\n${roster}\nWrite a 1-sentence election charter summary and 2 short acceptance quotes (<110 chars).`
            : `World:${body.compactWorld}\nCouncil:\n${roster}\nDecide socialStructure (keep or evolve), 1-sentence decree, and 2 short quotes (<110 chars).`;
    const sys = "Concise collective governance/planning ruling for Meridian Tower. Valid JSON only.";

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction: sys,
      generation_config: {
        thinking_level: "minimal",
      },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            policy: {
              type: "string",
              enum: ["equal_ration", "need_based", "market_auction", "guild_priority", "elite_claim"],
            },
            recommendedStructure: {
              type: "string",
              enum: [
                "Open Market Commons",
                "Mutual Aid Cooperative",
                "Merchant Syndicate",
                "Penthouse Oligarchy",
                "Civic Assembly",
              ],
            },
            summary: { type: "string" },
            quotes: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  agentId: { type: "string" },
                  text: { type: "string" },
                },
                required: ["agentId", "text"],
              },
            },
          },
          required: ["policy", "recommendedStructure", "summary", "quotes"],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || "{}";
    const parsed = JSON.parse(rawText);
    const promptTokens = estimateTokens(sys + prompt);
    const completionTokens = estimateTokens(rawText);

    res.json({
      ...parsed,
      usage: { promptTokens, completionTokens },
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  const distDir = path.resolve(__dirname, "dist");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Meridian Tower server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
