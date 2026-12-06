import {
  DEFAULT_DART_WEIGHTS,
  RetrievalType,
  buildFeatureVector,
  dartSchedule,
  predictRecall,
} from "@/lib/dart";
import { ContextItem, pickDiverseContext } from "@/lib/contextDiversity";

export type DartLabProfileId = "new" | "fragile" | "stable";

export type DartLabProfile = {
  id: DartLabProfileId;
  label: string;
  description: string;
  word: string;
  meaning: string;
  cefr: number;
  accuracy: number;
  timesReviewed: number;
  lastRetrievalType: RetrievalType;
  contexts: ContextItem[];
  seenContextIds: string[];
};

export const RETRIEVAL_LABELS = [
  "Trắc nghiệm nhận biết",
  "Điền từ vào chỗ trống",
  "Viết câu có ràng buộc",
  "Diễn đạt lại trong ngữ cảnh",
] as const;

export const DART_LAB_PROFILES: DartLabProfile[] = [
  {
    id: "new",
    label: "Từ mới",
    description: "Ít lịch sử ôn, độ chắc chắn còn thấp.",
    word: "adapt",
    meaning: "thích nghi",
    cefr: 2,
    accuracy: 0.5,
    timesReviewed: 0,
    lastRetrievalType: 0,
    contexts: [
      { id: "new-class", text: "Students adapt to a new classroom routine.", embedding: [0.9, 0.1, 0.1] },
      { id: "new-climate", text: "Animals adapt to changes in climate.", embedding: [0.1, 0.9, 0.2] },
      { id: "new-tool", text: "We adapted the tool for younger learners.", embedding: [0.2, 0.2, 0.9] },
    ],
    seenContextIds: ["new-class"],
  },
  {
    id: "fragile",
    label: "Đang dễ quên",
    description: "Đã ôn vài lần nhưng độ chính xác còn thấp.",
    word: "evidence",
    meaning: "bằng chứng",
    cefr: 3,
    accuracy: 0.4,
    timesReviewed: 5,
    lastRetrievalType: 1,
    contexts: [
      { id: "fragile-report", text: "The report needs stronger evidence.", embedding: [0.95, 0.1, 0.05] },
      { id: "fragile-court", text: "The court reviewed the available evidence.", embedding: [0.1, 0.95, 0.1] },
      { id: "fragile-science", text: "Scientists compare evidence before drawing a conclusion.", embedding: [0.1, 0.2, 0.95] },
    ],
    seenContextIds: ["fragile-report"],
  },
  {
    id: "stable",
    label: "Đã nhớ khá chắc",
    description: "Nhiều lượt ôn và độ chính xác cao.",
    word: "sustain",
    meaning: "duy trì",
    cefr: 4,
    accuracy: 0.92,
    timesReviewed: 14,
    lastRetrievalType: 2,
    contexts: [
      { id: "stable-energy", text: "The battery can sustain the device for ten hours.", embedding: [0.9, 0.15, 0.05] },
      { id: "stable-learning", text: "Short reviews help sustain learning over time.", embedding: [0.15, 0.9, 0.15] },
      { id: "stable-growth", text: "The team needs a plan to sustain long-term growth.", embedding: [0.1, 0.15, 0.95] },
    ],
    seenContextIds: ["stable-energy"],
  },
];

export type DartLabDecision = {
  policy: "DART fixed demo + CARTS-Lite context sandbox";
  policyVersion: "dart-lab-v3-fixed-demo";
  evidenceLevel: "synthetic-demo-only";
  when: {
    intervalDays: number;
    halfLifeDays: number;
    targetRecall: number;
    predictedRecall: number;
  };
  what: {
    word: string;
    meaning: string;
    contextId: string;
    context: string;
    diversityScore: number;
    fallbackUsed: boolean;
  };
  how: {
    retrievalType: RetrievalType;
    taskLabel: (typeof RETRIEVAL_LABELS)[number];
    medium: "text";
    prompt: string;
  };
};

export function runDartLabDecision(
  profile: DartLabProfile,
  targetRecall = 0.9,
): DartLabDecision {
  const safeTarget = Math.min(0.95, Math.max(0.75, targetRecall));
  const features = buildFeatureVector({
    cefr: profile.cefr,
    wordFrequency: 1000,
    userAverageAccuracy: profile.accuracy,
    timesReviewed: profile.timesReviewed,
    recentJudgeComposite: 0.5,
  });
  const schedule = dartSchedule(
    DEFAULT_DART_WEIGHTS,
    features,
    profile.lastRetrievalType,
    safeTarget,
  );
  const seen = profile.contexts.filter((context) => profile.seenContextIds.includes(context.id));
  const contextChoice = pickDiverseContext(profile.contexts, seen, 0.2);
  if (!contextChoice) throw new Error("Synthetic context pool must not be empty");

  const taskLabel = RETRIEVAL_LABELS[schedule.nextRetrievalType];
  return {
    policy: "DART fixed demo + CARTS-Lite context sandbox",
    policyVersion: "dart-lab-v3-fixed-demo",
    evidenceLevel: "synthetic-demo-only",
    when: {
      intervalDays: schedule.intervalDays,
      halfLifeDays: schedule.halfLife,
      targetRecall: safeTarget,
      // The scheduler enforces a minimum one-day interval. Report recall at
      // the interval actually displayed, not at the unclamped raw tNext.
      predictedRecall: predictRecall(schedule.halfLife, schedule.intervalDays),
    },
    what: {
      word: profile.word,
      meaning: profile.meaning,
      contextId: contextChoice.chosen.id,
      context: contextChoice.chosen.text ?? "",
      diversityScore: contextChoice.score,
      fallbackUsed: contextChoice.fallbackUsed,
    },
    how: {
      retrievalType: schedule.nextRetrievalType,
      taskLabel,
      medium: "text",
      prompt: `${taskLabel}: dùng “${profile.word}” trong ngữ cảnh “${contextChoice.chosen.text ?? ""}”`,
    },
  };
}
