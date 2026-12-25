
import express from "express";
import OpenAI from "openai";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config();

const app = express();
app.use(express.json({ limit: "10kb" }));

const PORT = process.env.PORT || 3000;
const TABLE = "nova_memories_v3";

const required = [
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "GAME_SERVER_SECRET",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY"
];

for (const key of required) {
  if (!process.env[key]) {
    console.error("Missing environment variable:", key);
    process.exit(1);
  }
}

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

app.get("/", async (req, res) => {
  const { error } = await supabase
    .from(TABLE)
    .select("player_id")
    .limit(1);

  if (error) {
    console.error("DATABASE ERROR:", error.message);
    return res.status(500).json({
      status: "NOVA OFFLINE",
      memory: "DATABASE ERROR"
    });
  }

  res.json({
    status: "NOVA AI 3.0 ONLINE",
    memory: "CONNECTED"
  });
});

app.post("/chat", async (req, res) => {
  if (
    req.headers["x-game-secret"] !==
    process.env.GAME_SERVER_SECRET
  ) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const { playerId, playerName, message } = req.body;

    if (
      typeof playerId !== "string" ||
      !playerId.trim() ||
      playerId.length > 50 ||
      typeof message !== "string" ||
      !message.trim() ||
      message.length > 500
    ) {
      return res.status(400).json({ error: "Invalid request" });
    }

    const { data, error } = await supabase
      .from(TABLE)
      .select("history")
      .eq("player_id", playerId)
      .maybeSingle();

    if (error) throw error;

    const history = Array.isArray(data?.history)
      ? data.history
      : [];

    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL,
      instructions: `
You are NOVA AI 3.0, a friendly Roblox AI assistant.
Understand Bangla and English.
Reply in the player's language.
Never request passwords or private information.
Keep answers simple and helpful.
Player name: ${String(playerName || "Player").slice(0, 30)}
`,
      input: [
        ...history,
        { role: "user", content: message.trim() }
      ],
      max_output_tokens: 350
    });

    const reply = response.output_text ||
      "Sorry, NOVA could not reply.";

    const updatedHistory = [
      ...history,
      { role: "user", content: message.trim() },
      { role: "assistant", content: reply }
    ].slice(-12);

    const { error: saveError } = await supabase
      .from(TABLE)
      .upsert({
        player_id: playerId,
        history: updatedHistory,
        updated_at: new Date().toISOString()
      }, { onConflict: "player_id" });

    if (saveError) throw saveError;

    return res.json({ reply, memory: "saved" });

  } catch (error) {
    console.error("NOVA ERROR:", error.message);
    return res.status(500).json({
      error: "AI service unavailable"
    });
  }
});

app.listen(PORT, () => {
  console.log("NOVA AI 3.0 ONLINE:", PORT);
});
