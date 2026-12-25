import { Spend, Audit } from "./records.js";
import { limit } from "./scheme.js";
import ApiError from "../utils/ApiError.js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
export const month = () => new Date().toISOString().slice(0, 7);
const price = (input, output) =>
  (input * Number(process.env.IOSH_INPUT_USD_M ?? 3) +
    output * Number(process.env.IOSH_OUTPUT_USD_M ?? 15)) /
  1e6;
export async function reserve(amount) {
  const _id = month(),
    cap = Number(process.env.IOSH_MONTHLY_USD ?? 25);
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !Number.isFinite(cap) ||
    cap <= 0
  )
    throw new ApiError(503, "Invalid or disabled Claude budget");
  await Spend.updateOne(
    { _id },
    { $setOnInsert: { usd: 0 } },
    { upsert: true },
  );
  const result = await Spend.updateOne(
    { _id, usd: { $lte: cap - amount } },
    { $inc: { usd: amount, calls: 1 } },
  );
  if (!result.modifiedCount)
    throw new ApiError(429, "Monthly Claude budget exhausted");
  return _id;
}
export async function ask({
  reference,
  actor,
  client,
  system,
  text,
  pdf,
  pages = 0,
  schema,
  check,
}) {
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";
  let details = { model, kind: pdf ? "transcription" : "interpretation" };
  try {
    if (!client && !process.env.ANTHROPIC_API_KEY)
      throw new ApiError(503, "Claude key required");
    const bytes = Buffer.byteLength(system + text);
    if (bytes > limit("IOSH_INPUT_BYTES", 24000, 80000))
      throw new ApiError(422, "Input exceeds budget");
    const timeout = limit("ANTHROPIC_TIMEOUT_MS", 40000, 45000),
      max_tokens = limit("ANTHROPIC_MAX_TOKENS", 4096, 8192);
    const retries = limit("ANTHROPIC_MAX_RETRIES", 0, 2, 0);
    const api = client || new Anthropic({ timeout, maxRetries: retries });
    const config = {
      model,
      max_tokens,
      system,
      messages: [
        {
          role: "user",
          content: pdf
            ? [
                {
                  type: "document",
                  source: {
                    type: "base64",
                    media_type: "application/pdf",
                    data: pdf.toString("base64"),
                  },
                },
                { type: "text", text },
              ]
            : text,
        },
      ],
      output_config: { format: zodOutputFormat(schema) },
    };
    const amount =
      price(bytes + 1500 + pages * 4500, max_tokens) * (1 + retries);
    const id = await reserve(amount);
    let msg;
    try {
      msg = await api.messages.parse(config, {
        signal: AbortSignal.timeout(timeout),
      });
    } catch (e) {
      if ([400, 401, 403, 404, 422, 429].includes(e.status))
        await Spend.updateOne({ _id: id }, { $inc: { usd: -amount } });
      throw e;
    }
    const u = msg.usage,
      cost = price(u.input_tokens, u.output_tokens);
    details = {
      ...details,
      model: msg.model,
      usage: u,
      request: msg._request_id,
      estimatedUSD: cost,
    };
    await Spend.updateOne({ _id: id }, { $inc: { usd: cost - amount } });
    if (msg.stop_reason !== "end_turn") throw Error("Incomplete result");
    return check(schema.parse(msg.parsed_output));
  } catch (e) {
    details.error = { name: e.name, status: e.status || e.statusCode || 502 };
    if (e instanceof ApiError) throw e;
    throw new ApiError(
      502,
      "Claude response unavailable or invalid. Check billing, credentials and limits.",
    );
  } finally {
    await Audit.create({ action: "claude", reference, actor, details });
  }
}
