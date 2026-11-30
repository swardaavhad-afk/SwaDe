import "server-only";
import { buildChatTurns, stateSummary, type ContextMessage } from "@/domain/ai/context";
import { estimateCostMicros } from "@/domain/ai/pricing";
import { decideTurn } from "@/domain/ai/turn-outcome";
import { assistantTurnSchema, extractedRequirementsSchema, type AssistantTurn } from "@/domain/ai/turn-schema";
import type { QuickRead } from "@/domain/intents/quick-classifier";
import { TERMINAL_STATES } from "@/domain/tasks/states";
import { serverEnv } from "@/lib/env";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { systemWriter } from "@/server/system/admin-client";
import { clearStaleAreaPoint } from "@/server/geo/stale";
import { ensurePlan } from "@/server/plans/service";
import { transitionPath } from "@/server/tasks/transitions";
import { TASK_ASSISTANT_SYSTEM_PROMPT } from "./prompts";
import type { AiCallMeta, ModelTier, StructuredResult } from "./provider";
import { configCooldown, getAiProvider, quotaCooldown } from "./registry";

/**
 * Runs one assistant turn on a task.
 *
 * Flow: limits → context (this task only) → fast model → (escalate to the
 * smart model once on retryable failure) → decide in code → guard reply →
 * write reply, requirements and state changes via the system writer.
 *
 * Never throws for AI problems: failures leave the task unchanged and post an
 * honest system note, so the conversation can continue.
 */

export type TurnStatus = "replied" | "unavailable" | "rate_limited" | "limit_task" | "limit_user" | "failed" | "skipped";

// Generous enough for models that count thinking tokens against the output limit.
const MAX_OUTPUT_TOKENS = 2_048;

async function logUsage(params: {
  userId: string;
  taskId: string;
  meta: AiCallMeta | null;
  tier: ModelTier;
  model: string;
  provider: string;
  outcome: "ok" | "refusal" | "invalid_output" | "error" | "guarded";
  errorCode?: string;
}) {
  const { meta } = params;
  const { error } = await systemWriter()
    .from("ai_usage")
    .insert({
      user_id: params.userId,
      task_id: params.taskId,
      provider: params.provider,
      model: meta?.model ?? params.model,
      tier: params.tier,
      purpose: "task_turn",
      outcome: params.outcome,
      error_code: params.errorCode ?? null,
      input_tokens: meta?.usage.inputTokens ?? 0,
      output_tokens: meta?.usage.outputTokens ?? 0,
      cache_read_tokens: meta?.usage.cacheReadTokens ?? 0,
      cache_write_tokens: meta?.usage.cacheWriteTokens ?? 0,
      cost_usd_micros: meta ? (meta.billing === "free" ? 0 : estimateCostMicros(meta.model, meta.usage)) : null,
      latency_ms: meta?.latencyMs ?? null,
    });
  if (error) console.error("[ai] usage log failed", error.code);
}

async function underLimits(userId: string, taskId: string): Promise<"ok" | "limit_task" | "limit_user"> {
  const env = serverEnv();
  const admin = systemWriter();
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [perTask, perUser] = await Promise.all([
    admin.from("ai_usage").select("id", { count: "exact", head: true }).eq("task_id", taskId),
    admin.from("ai_usage").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", dayAgo),
  ]);
  if (perTask.error || perUser.error) throw new Error("ai usage count failed");
  if ((perTask.count ?? 0) >= env.AI_MAX_CALLS_PER_TASK) return "limit_task";
  if ((perUser.count ?? 0) >= env.AI_MAX_CALLS_PER_USER_PER_DAY) return "limit_user";
  return "ok";
}

const QUOTA_NOTE =
  "SwaDe's assistant is busy right now (usage limit reached). Your message is saved. Try again in a few minutes.";

const UNAVAILABLE_NOTE = "SwaDe's assistant isn't available right now. Your message is saved on this task.";

async function postSystemNote(userId: string, taskId: string, content: string, kind: string) {
  await systemWriter()
    .from("task_messages")
    .insert({ task_id: taskId, user_id: userId, role: "system", content, metadata: { kind } });
}

export async function runAssistantTurn(userId: string, taskId: string): Promise<TurnStatus> {
  const provider = await getAiProvider();
  if (!provider) return "unavailable";

  // 1. Load with the user's own client (RLS = ownership check).
  const supabase = await createSupabaseServerClient();
  const [{ data: task }, { data: messages }, { data: prefs }] = await Promise.all([
    supabase.from("tasks").select("id, state, quick_read, requirements").eq("id", taskId).maybeSingle(),
    supabase.from("task_messages").select("role, content").eq("task_id", taskId).order("created_at").limit(200),
    supabase.from("user_preferences").select("location_label, city").eq("user_id", userId).maybeSingle(),
  ]);
  if (!task || !messages || TERMINAL_STATES.has(task.state)) return "skipped";

  // 2. Quota circuit breaker: don't call a provider that just told us we're out of quota.
  if (quotaCooldown.isActive()) {
    await postSystemNote(userId, taskId, QUOTA_NOTE, "ai_error");
    return "rate_limited";
  }
  if (configCooldown.isActive()) {
    await postSystemNote(userId, taskId, UNAVAILABLE_NOTE, "ai_error");
    return "unavailable";
  }

  // 3. Limits.
  const limit = await underLimits(userId, taskId);
  if (limit !== "ok") {
    await postSystemNote(
      userId,
      taskId,
      limit === "limit_task"
        ? "SwaDe's assistant has reached its reply limit for this task. Your messages are still saved."
        : "SwaDe's assistant has reached today's reply limit for your account. Your messages are still saved. Try again tomorrow.",
      "ai_limit",
    );
    return limit;
  }

  // 4. Context: this task's conversation + a factual state summary.
  const known = extractedRequirementsSchema.safeParse(task.requirements);
  const savedArea = [prefs?.location_label, prefs?.city].filter(Boolean).join(", ") || null;
  const turns = buildChatTurns(messages as ContextMessage[]);
  if (turns.length === 0) return "skipped";
  const last = turns[turns.length - 1]!;
  last.content = `${stateSummary({
    known: known.success ? known.data : null,
    quickRead: (task.quick_read as unknown as QuickRead | null) ?? null,
    savedArea,
  })}\n\n${last.content}`;

  // 5. Call: fast tier first; one escalation to the smart tier on retryable failure.
  let result: StructuredResult<AssistantTurn> | null = null;
  let tierUsed: ModelTier = "fast";
  for (const tier of ["fast", "smart"] as const) {
    tierUsed = tier;
    result = await provider.generateStructured({
      tier,
      system: TASK_ASSISTANT_SYSTEM_PROMPT,
      turns,
      schema: assistantTurnSchema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    });
    if (!result.ok) {
      await logUsage({
        userId,
        taskId,
        meta: result.meta,
        tier,
        model: provider.modelFor(tier),
        provider: provider.name,
        outcome: result.code === "refusal" ? "refusal" : result.code === "invalid_output" ? "invalid_output" : "error",
        errorCode: result.code,
      });
      // Escalate once (the smart model has its own quota, so this also covers a fast-model 429).
      if (result.retryable && tier === "fast") continue;
    }
    break;
  }

  const rateLimited = Boolean(result && !result.ok && result.code === "rate_limited");
  if (rateLimited) {
    const ms = quotaCooldown.trip();
    console.warn(`[ai] ${provider.name} quota exhausted; pausing AI calls for ${Math.round(ms / 1000)}s`);
    await postSystemNote(userId, taskId, QUOTA_NOTE, "ai_error");
    return "rate_limited";
  }
  if (result && !result.ok && result.code === "auth") {
    const ms = configCooldown.trip();
    console.error(
      `[ai] ${provider.name} rejected the request as unauthorised (check the API key, and that the project is eligible ` +
        `for the configured tier). Pausing AI calls for ${Math.round(ms / 1000)}s.`,
    );
    await postSystemNote(userId, taskId, UNAVAILABLE_NOTE, "ai_error");
    return "unavailable";
  }
  if (result?.ok) {
    quotaCooldown.reset();
    configCooldown.reset();
  }

  if (!result || !result.ok) {
    const code = result && !result.ok ? result.code : "unavailable";
    await postSystemNote(
      userId,
      taskId,
      code === "refusal"
        ? "SwaDe's assistant can't help with this request. Your message is saved on the task."
        : "SwaDe's assistant couldn't reply just now. Your message is saved. Try sending another message in a little while.",
      "ai_error",
    );
    return "failed";
  }

  // 6. Defensive re-validation (the SDK already parsed against the schema).
  const parsed = assistantTurnSchema.safeParse(result.data);
  if (!parsed.success) {
    await logUsage({ userId, taskId, meta: result.meta, tier: tierUsed, model: result.meta.model, provider: provider.name, outcome: "invalid_output" });
    await postSystemNote(userId, taskId, "SwaDe's assistant couldn't reply just now. Your message is saved.", "ai_error");
    return "failed";
  }

  // 7. Decide in code.
  const userTexts = messages.filter((m) => m.role === "user").map((m) => m.content);
  const outcome = decideTurn({
    currentState: task.state,
    previous: known.success ? known.data : null,
    turn: parsed.data,
    userTexts,
  });
  await logUsage({
    userId,
    taskId,
    meta: result.meta,
    tier: tierUsed,
    model: result.meta.model,
    provider: provider.name,
    outcome: outcome.replyGuarded ? "guarded" : "ok",
    errorCode: outcome.replyGuarded ? outcome.guardReasons.join(",").slice(0, 60) : undefined,
  });

  // 8. Write (system writer, after the RLS-scoped read above confirmed ownership).
  const admin = systemWriter();
  const requirementsJson = outcome.requirements as unknown as Json;
  const { error: msgErr } = await admin.from("task_messages").insert({
    task_id: taskId,
    user_id: userId,
    role: "assistant",
    content: outcome.reply,
    metadata: {
      kind: "assistant_turn",
      engine: "ai",
      model: result.meta.model,
      tier: tierUsed,
      requirements: requirementsJson,
      missing: outcome.missing,
      supported: outcome.supported,
      guarded: outcome.replyGuarded,
    },
  });
  if (msgErr) {
    console.error("[ai] reply insert failed", msgErr.code);
    return "failed";
  }

  const { error: updErr } = await admin
    .from("tasks")
    .update({
      intent: outcome.intent,
      category: outcome.category,
      requirements: requirementsJson,
      requirements_complete: outcome.requirementsComplete,
    })
    .eq("id", taskId)
    .eq("user_id", userId);
  if (updErr) console.error("[ai] task update failed", updErr.code);
  else await clearStaleAreaPoint(userId, taskId, known.success ? known.data.location : null, outcome.requirements.location);

  if (outcome.transitions.length) {
    await transitionPath({
      taskId,
      userId,
      from: task.state,
      path: outcome.transitions,
      actor: "ai",
      type: "assistant_turn",
      data: { missing: outcome.missing, model: result.meta.model },
    });
  }
  // Complete requirements → deterministic plan (no AI involved in the plan itself).
  if (outcome.requirementsComplete) {
    const planned = await ensurePlan(userId, taskId).catch(() => "failed" as const);
    if (planned === "failed") console.error("[ai] planning after assistant turn failed");
  }
  return "replied";
}
