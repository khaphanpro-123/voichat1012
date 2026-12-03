// Server-only emergency switch. The current production User schema has no
// trustworthy classroom realm, so enabling this affects all accounts.
export function isPaidAiDisabled(): boolean {
  return process.env.PAID_AI_DISABLED === "true";
}

// Routes with direct provider calls, AI helper calls, provider probes, or
// queued/proxied AI work. Keep this manifest aligned with paidAiPolicy.test.ts.
export const paidAiApiPaths = [
  "/api/admin/research/judge",
  "/api/ai-chat",
  "/api/ai-teacher/score-description",
  "/api/analyze-learning",
  "/api/analyze-text",
  "/api/async-upload",
  "/api/carts/schedule",
  "/api/audio/analyze",
  "/api/audio/compare",
  "/api/audio/embeddings",
  "/api/check-api-status",
  "/api/context-transfer/judge",
  "/api/debate-mode",
  "/api/debug/architecture-builder",
  "/api/debug/module-analyzer",
  "/api/debug/system-analyzer",
  "/api/debug/test-debate-pipeline",
  "/api/debug/vision-error-checker",
  "/api/debug/vision-master",
  "/api/document-vocabulary",
  "/api/english-live-chat",
  "/api/extract-vocabulary",
  "/api/generate-flashcard",
  "/api/generate-image",
  "/api/image-describe",
  "/api/image-learn-english",
  "/api/image-vocabulary-game",
  "/api/image-vocabulary-learning",
  "/api/media-learning-enhanced",
  "/api/media-learning",
  "/api/ocr-extract",
  "/api/pdf-vocabulary",
  "/api/pronunciation",
  "/api/proxy/ablation-study",
  "/api/proxy/upload-document-complete",
  "/api/rag/chat",
  "/api/rag/ingest-all",
  "/api/research/schedule",
  "/api/retrieval-task/generate",
  "/api/score-pronunciation",
  "/api/smart-chat",
  "/api/smart-extract",
  "/api/smart-image-search",
  "/api/test-smart-chat",
  "/api/test-image-search",
  "/api/speech/transcribe",
  "/api/translate-vietnamese",
  "/api/translate-vocabulary-full",
  "/api/upload-document-complete",
  "/api/vision/align",
  "/api/vision/analyze",
  "/api/vision/feedback",
  "/api/vocabulary-expand",
  "/api/vocabulary-flashcard",
  "/api/voice-analysis",
  "/api/voice-chat-enhanced",
  "/api/voice-chat-live",
  "/api/writing-practice",
] as const;

export function isPaidAiApi(pathname: string): boolean {
  return paidAiApiPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
