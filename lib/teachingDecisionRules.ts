import type { RetrievalType } from "@/lib/dart";

// Server-only teacher/operator configuration. Example shape (replace the ID
// with an owned vocabulary ID):
// {"timingRuleVersion":"timing-v1","algorithm":"dart",
//  "selectionRuleVersion":"selection-v1","presentationRuleVersion":"presentation-v1",
//  "items":[{"wordId":"0123456789abcdef01234567","senseId":"sense-1",
//  "senseText":"sách","contextId":"context-1","contextText":"I read a book.",
//  "promptVersion":"prompt-v1","taskFormat":1,"medium":"text_audio"}]}

export type TeachingMedium = "text" | "text_audio";
export interface TeachingDecisionRule {
  wordId: string;
  senseId: string;
  senseText: string;
  contextId: string;
  contextText: string;
  promptVersion: string;
  taskFormat: RetrievalType;
  medium: TeachingMedium;
}
export interface TeachingDecisionConfig {
  timingRuleVersion: string;
  algorithm: "sm2" | "hlr" | "dart";
  selectionRuleVersion: string;
  presentationRuleVersion: string;
  items: TeachingDecisionRule[];
}

const label = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(value);
const content = (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.length <= 500;

export function teachingDecisionsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === "preview" && env.TEACHING_THREE_DECISIONS_ENABLED === "true";
}

export function readTeachingDecisionConfig(raw: unknown): TeachingDecisionConfig {
  let parsed: unknown;
  try { parsed = JSON.parse(String(raw)); } catch { throw new Error("Invalid teacher decision config"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid teacher decision config");
  const config = parsed as Record<string, unknown>;
  if (!label(config.timingRuleVersion) || !["sm2", "hlr", "dart"].includes(config.algorithm as string) ||
      !label(config.selectionRuleVersion) || !label(config.presentationRuleVersion) ||
      !Array.isArray(config.items) || config.items.length < 1 || config.items.length > 50) {
    throw new Error("Invalid teacher decision config");
  }
  const seen = new Set<string>();
  for (const candidate of config.items) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) throw new Error("Invalid teacher decision rule");
    const rule = candidate as Record<string, unknown>;
    if (typeof rule.wordId !== "string" || !/^[a-fA-F0-9]{24}$/.test(rule.wordId) ||
        seen.has(rule.wordId.toLowerCase()) || !label(rule.senseId) || !content(rule.senseText) ||
        !label(rule.contextId) || !content(rule.contextText) || !label(rule.promptVersion) ||
        ![0, 1, 2, 3].includes(rule.taskFormat as number) ||
        !["text", "text_audio"].includes(rule.medium as string)) {
      throw new Error("Invalid teacher decision rule");
    }
    seen.add(rule.wordId.toLowerCase());
  }
  return config as unknown as TeachingDecisionConfig;
}

export function canonicalTeachingDecisionConfig(config: TeachingDecisionConfig): TeachingDecisionConfig {
  return {
    timingRuleVersion: config.timingRuleVersion,
    algorithm: config.algorithm,
    selectionRuleVersion: config.selectionRuleVersion,
    presentationRuleVersion: config.presentationRuleVersion,
    items: config.items.map((item) => ({
      wordId: item.wordId,
      senseId: item.senseId,
      senseText: item.senseText.trim(),
      contextId: item.contextId,
      contextText: item.contextText.trim(),
      promptVersion: item.promptVersion,
      taskFormat: item.taskFormat,
      medium: item.medium,
    })),
  };
}

export function readSyntheticTeachingOperatorConfig(raw: unknown): TeachingDecisionConfig {
  const config = canonicalTeachingDecisionConfig(readTeachingDecisionConfig(raw));
  const syntheticLabel = (value: string) => value.startsWith("synthetic-qa-");
  if (config.items.length > 2 || !syntheticLabel(config.timingRuleVersion) ||
      !syntheticLabel(config.selectionRuleVersion) || !syntheticLabel(config.presentationRuleVersion) ||
      config.items.some((item) => !syntheticLabel(item.senseId) || !syntheticLabel(item.contextId) ||
        !syntheticLabel(item.promptVersion))) {
    throw new Error("Operator config must be isolated synthetic QA data");
  }
  return config;
}

export function taskFromTeacherRule(word: string, rule: TeachingDecisionRule) {
  const term = word.trim();
  const context = rule.contextText.trim();
  if (!term) throw new Error("Missing word text");
  if (rule.taskFormat === 0) return { type: 0 as const,
    prompt: `Bạn có nhớ nghĩa của “${term}” không?`, answerHint: rule.senseText };
  if (rule.taskFormat === 1) {
    const at = context.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
    if (at < 0) throw new Error("Cloze context does not contain selected word");
    return { type: 1 as const, prompt: `Điền từ còn thiếu: ${context.slice(0, at)}____${context.slice(at + term.length)}`,
      answerHint: `${term} — ${rule.senseText}` };
  }
  if (rule.taskFormat === 2) return { type: 2 as const,
    prompt: `Tự viết một câu mới có từ “${term}” theo ngữ cảnh: ${context}`,
    answerHint: `Nghĩa: ${rule.senseText}` };
  return { type: 3 as const, prompt: `Viết lại câu sau theo cách khác nhưng giữ ý chính: ${context}`,
    answerHint: `Từ gợi ý: ${term} — ${rule.senseText}` };
}
