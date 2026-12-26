"use client";

/**
 * Study session runner (Ngày 18 kế hoạch — chưa từng được build đúng).
 *
 * Flow per PLAN_45_DAYS.md Ngày 18:
 *   1. Lấy danh sách từ đến hạn (GET /api/research/words + local due tracking)
 *   2. Với từng từ: gọi /api/dart/schedule → nhận nextRetrievalType (d ∈ 0..3)
 *   3. Render đúng component task (MCQ / cloze / gen / paraphrase)
 *   4. Nộp → POST /api/research/review → nhận trạng thái → sang từ kế tiếp
 *   5. Offline: lưu submission vào IndexedDB, sync khi có mạng
 *
 * Blinding (D-002 / Ngày 19): UI **giống hệt** cho cả 3 nhánh DART / HLR / SM-2.
 * KHÔNG show tên nhánh, KHÔNG show retrievalType name — chỉ render input widget
 * phù hợp. Học viên chỉ thấy "câu hỏi" không thấy jargon.
 *
 * Exit criterion Ngày 18: 20 từ liên tiếp không lỗi, tắt mạng giữa chừng vẫn không
 * mất câu trả lời.
 *
 * D-011 palette (Duolingo) giữ nhất quán với dart-lab landing.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import ReviewCard from "@/components/research/ReviewCard";

type RetrievalType = 0 | 1 | 2 | 3;

const C = {
  green: "#58cc02", greenDark: "#58a700", greenLight: "#d7ffb8",
  yellow: "#ffc800", yellowDark: "#e5a500", yellowLight: "#fff4d6",
  red: "#ff4b4b", redDark: "#ea2b2b", redLight: "#ffdfe0",
  blue: "#1cb0f6", blueDark: "#0a91d3", blueLight: "#ddf4ff",
  purple: "#ce82ff", purpleDark: "#a560e8", purpleLight: "#f4e4ff",
  grayText: "#4b4b4b", grayBorder: "#e5e5e5", grayLight: "#f7f7f7",
};

// ═════════════════════════════════════════════════════════════════════════════
// TYPES
// ═════════════════════════════════════════════════════════════════════════════

interface WordEntry {
  id: string;
  word: string;
  band?: string;      // CEFR band
  defVi?: string;     // Vietnamese gloss (only shown after answer)
  // ── Trường đầy đủ từ /api/research/words (PublicWordEntry) — dùng trong
  //    policy mode (decide-driven). Optional vì demo path chỉ có field tối thiểu.
  cefrBand?: "B1" | "B2";
  partOfSpeech?: string;
  lemma?: string;
  definition?: string;
  viDefinition?: string;
  distractors?: [string, string, string];
  sentences?: string[];
  collocations?: string[];
}

interface Task {
  vocabularyId: string;
  word: string;
  retrievalType: RetrievalType;
  prompt: string;                 // fully-rendered question
  options?: string[];             // MCQ only
  expectedAnswer: string;         // gold answer (client-side eval for immediate feedback)
  weightsVersion: string;
  featureVector: number[];
}

interface PendingSubmission {
  clientEventId: string;          // UUIDv4
  sessionId: string;
  vocabularyId: string;
  word: string;
  retrievalType: RetrievalType;
  featureVector: number[];
  taskPrompt: string;
  servedWeightsVersion: string;
  scheduledAt: string;
  servedAt: string;
  elapsedMs: number;
  recall: 0 | 1;
  responseTimeMs: number;
  answerText: string;             // learner's typed / picked answer
}

// ═════════════════════════════════════════════════════════════════════════════
// IndexedDB helpers — minimal, no library
// ═════════════════════════════════════════════════════════════════════════════

const DB_NAME = "voichat-study";
const STORE = "pending-submissions";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "clientEventId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(sub: PendingSubmission): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(sub);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(clientEventId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(clientEventId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbAll(): Promise<PendingSubmission[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result as PendingSubmission[]);
    req.onerror = () => reject(req.error);
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// UI atoms (Duolingo palette, D-011)
// ═════════════════════════════════════════════════════════════════════════════

function BigButton({ onClick, disabled, children, color = "green", size = "md" }: any) {
  const p = {
    green:  { bg: C.green,  shadow: C.greenDark,  text: "white" },
    yellow: { bg: C.yellow, shadow: C.yellowDark, text: C.grayText },
    red:    { bg: C.red,    shadow: C.redDark,    text: "white" },
    blue:   { bg: C.blue,   shadow: C.blueDark,   text: "white" },
    white:  { bg: "white",  shadow: C.grayBorder, text: C.grayText },
  }[color as string]!;
  const sz = size === "lg" ? "text-lg px-8 py-4" : size === "sm" ? "text-sm px-4 py-2" : "text-base px-6 py-3";
  return (
    <button onClick={onClick} disabled={disabled}
      className={`${sz} font-bold uppercase tracking-wide rounded-2xl transition-all active:translate-y-1 active:shadow-none disabled:opacity-40 disabled:cursor-not-allowed`}
      style={{ background: p.bg, color: p.text, boxShadow: `0 4px 0 ${p.shadow}`, border: `2px solid ${p.shadow}` }}>
      {children}
    </button>
  );
}

// Task rendering moved to components/research/ReviewCard.tsx (D-017 follow-up).
// It handles all 4 retrievalTypes with the blinding-safe design from
// research/mockups/review_ui_v1.html.

// ═════════════════════════════════════════════════════════════════════════════
// Task fetcher & grader (simplified — real prod would call generateRetrievalTask)
// ═════════════════════════════════════════════════════════════════════════════

// For pilot / dev, we fabricate tasks client-side from the word entry.
// In production this would call /api/retrieval-task/generate which uses the
// cached callAICached (D-013) to keep task content consistent across the arm.
function fabricateTaskFromWord(word: WordEntry, retrievalType: RetrievalType, weightsVersion: string, featureVector: number[]): Task {
  const w = word.word;
  const promptByType: Record<RetrievalType, string> = {
    0: `"${w}" nghĩa là gì?`,
    1: `Điền từ vào chỗ trống: "The idea is ____ to the audience."`,
    2: `Đặt một câu ngắn dùng từ "${w}".`,
    3: `Viết lại đoạn văn ngắn dùng từ "${w}" một cách tự nhiên.`,
  };
  const optionsByType: Record<RetrievalType, string[] | undefined> = {
    0: [word.defVi || "định nghĩa 1", "định nghĩa 2 (nhiễu)", "định nghĩa 3 (nhiễu)", "định nghĩa 4 (nhiễu)"],
    1: undefined, 2: undefined, 3: undefined,
  };
  return {
    vocabularyId: word.id,
    word: w,
    retrievalType,
    prompt: promptByType[retrievalType],
    options: optionsByType[retrievalType],
    expectedAnswer: retrievalType === 0 ? (word.defVi || "định nghĩa 1") : w,
    weightsVersion,
    featureVector,
  };
}

// ── Policy-mode task builder ────────────────────────────────────────────────
// Dùng dữ liệu THẬT của word bank (definition/distractors/sentences) thay vì
// placeholder của fabricateTaskFromWord. retrievalType vẫn do RPTS→d mapping
// quyết định; expectedAnswer phải khớp gradeAnswer():
//   d=0 → expectedAnswer = definition (so khớp option đã chọn)
//   d=1/2/3 → expectedAnswer = word (cloze exact/lev≤1, gen = chứa từ đích)

/** Trần số lượt phục vụ trong một phiên policy-mode (exit criterion ~20). */
const SESSION_CAP = 20;

/** RPTS target "R"/"P" → retrievalType d ∈ {0..3}. Tất định theo số lượt đã
 *  phục vụ trong phiên — cùng (item, lượt) luôn ra cùng d, audit được qua
 *  ReviewLog.retrievalType. R → {0 MCQ, 1 Cloze}; P → {2 ConstrainedGen, 3 Para}. */
function mapTargetToRetrievalType(target: "R" | "P", servedCount: number): RetrievalType {
  const pool: RetrievalType[] = target === "P" ? [2, 3] : [0, 1];
  return pool[servedCount % pool.length];
}

/** Thay occurrence đầu tiên của từ (hoặc lemma) trong câu bằng "____". */
function blankOut(sentence: string, word: WordEntry): string {
  const candidates = [word.word, word.lemma].filter(Boolean) as string[];
  for (const c of candidates) {
    const re = new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(sentence)) return sentence.replace(re, "____");
  }
  return sentence;
}

function buildTaskFromBank(
  word: WordEntry,
  retrievalType: RetrievalType,
  weightsVersion: string,
  featureVector: number[],
  servedCount: number,
): Task {
  const w = word.word;
  const def = word.definition ?? "";
  const vi = word.viDefinition ?? word.defVi ?? "";
  const s0 = word.sentences?.[0];
  const s1 = word.sentences?.[1] ?? s0;

  let prompt = "";
  let options: string[] | undefined;
  let expectedAnswer = w;

  if (retrievalType === 0) {
    // MCQ: 1 đúng (definition) + 3 distractor từ bank; xoay vị trí đáp án
    // theo servedCount để tránh bias vị trí A.
    const all = [def, ...(word.distractors ?? [])].filter(Boolean);
    const shift = servedCount % Math.max(all.length, 1);
    options = [...all.slice(shift), ...all.slice(0, shift)];
    prompt = `"${w}" có nghĩa là gì?`;
    expectedAnswer = def;
    void vi; // gloss chỉ dùng sau khi trả lời — không đưa vào option
  } else if (retrievalType === 1) {
    prompt = s0
      ? `Điền từ vào chỗ trống: "${blankOut(s0, word)}"`
      : `Điền từ vào chỗ trống để hoàn thành câu có nghĩa với "${w}".`;
  } else if (retrievalType === 2) {
    const hint = word.collocations?.length
      ? ` (gợi ý: ${word.collocations.slice(0, 3).join(", ")})`
      : "";
    prompt = `Viết một câu ngắn dùng từ "${w}"${hint}.`;
  } else {
    prompt = s1
      ? `Viết lại đoạn văn sau bằng lời của bạn (2–3 câu), giữ ý chính: "${s1}"`
      : `Viết lại một ý ngắn về "${w}" bằng lời của bạn.`;
  }

  return {
    vocabularyId: word.id,
    word: w,
    retrievalType,
    prompt,
    options,
    expectedAnswer,
    weightsVersion,
    featureVector,
  };
}

// Very forgiving grader — L2 morphology tolerance à la Nation 2001.
function gradeAnswer(task: Task, answerText: string): 0 | 1 {
  const norm = (s: string) => s.trim().toLowerCase();
  if (task.retrievalType === 0) {
    return norm(answerText) === norm(task.expectedAnswer) ? 1 : 0;
  }
  const answer = norm(answerText);
  const gold = norm(task.expectedAnswer);
  if (task.retrievalType === 1) {
    // Cloze: exact match after normalisation OR edit-distance ≤ 1 for words ≥ 5
    if (answer === gold) return 1;
    if (gold.length >= 5 && levenshtein(answer, gold) <= 1) return 1;
    return 0;
  }
  // Gen / paraphrase: presence of target word = "recall" (proper judging via LLM)
  return answer.includes(gold) ? 1 : 0;
}

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[] = new Array(n + 1).fill(0).map((_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]; dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1]
        ? prev
        : 1 + Math.min(dp[j - 1], dp[j], prev);
      prev = tmp;
    }
  }
  return dp[n];
}

// ═════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═════════════════════════════════════════════════════════════════════════════

export default function StudyPage() {
  const [participantToken, setParticipantToken] = useState<string | null>(null);
  const [mode, setMode] = useState<"demo" | "policy" | null>(null);
  const [words, setWords] = useState<WordEntry[]>([]);
  const [wordIdx, setWordIdx] = useState(0);
  const [servedCount, setServedCount] = useState(0);   // policy-mode: số lượt đã phục vụ
  const wordCacheRef = useRef<Map<string, WordEntry>>(new Map());
  const [currentTask, setCurrentTask] = useState<Task | null>(null);
  const [taskStartTs, setTaskStartTs] = useState<number>(0);
  const [scheduledAt, setScheduledAt] = useState<string>("");
  const [feedback, setFeedback] = useState<null | { correct: 0 | 1; expected: string }>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [sessionId] = useState(() => `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const submissionsRef = useRef<PendingSubmission[]>([]);

  // ── Online status & IndexedDB restore ──────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    const on = () => { setOnline(true); flushPending(); };
    const off = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    // Load pending
    idbAll().then((list) => setPendingCount(list.length)).catch(() => {});
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Load participant token & word list on mount ────────────────────
  useEffect(() => {
    // Token flow: for pilot dev, read from localStorage; real enrolment writes it.
    const t = typeof window !== "undefined" ? localStorage.getItem("participantToken") : null;
    setParticipantToken(t);
    loadWords(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadWords(token: string | null) {
    setStatus("loading"); setError(null);
    try {
      // Policy mode (D-017): participant có token → item do /api/research/decide
      // chọn (WHEN→WHAT→HOW + DecisionLog), không dùng list cố định.
      if (token) {
        setMode("policy");
        setStatus("ready");
        return;
      }
      setMode("demo");
      // Dev / demo fallback — synthetic word list of 20 for exit criterion demo
      setWords(Array.from({ length: 20 }, (_, i) => ({
        id: `demo-w-${String(i).padStart(3, "0")}`,
        word: DEMO_WORDS[i % DEMO_WORDS.length],
        band: i % 2 === 0 ? "B1" : "B2",
        defVi: DEMO_DEF_VI[i % DEMO_DEF_VI.length],
      })));
      setStatus("ready");
    } catch (e: any) {
      setError(e.message);
      setStatus("idle");
    }
  }

  // ── Fetch next task via DART schedule + LLM generation ─────────────────
  const fetchNextTask = useCallback(async (word: WordEntry) => {
    setError(null);
    const sched = new Date().toISOString();
    setScheduledAt(sched);
    // Step 1: ask DART which retrievalType is next
    let rt: RetrievalType = 0;
    let weightsVersion = "default";
    let featureVector = [1, 0.4, 0.5, 0.5, 0.2, 0.5];
    try {
      const r = await fetch("/api/dart/schedule", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          vocabularyId: word.id,
          userId: participantToken ?? "demo-user",
          quality: 4,
          lastRetrievalType: 0,
        }),
      });
      const j = r.ok ? await r.json() : null;
      rt = (j?.schedule?.nextRetrievalType ?? 0) as RetrievalType;
      weightsVersion = j?.weightsVersion ?? "default";
      featureVector = j?.features?.featureVector ?? featureVector;
    } catch {
      // Offline / no participant — fall through with defaults
    }

    // Step 2: ask backend to LLM-generate task content (cached via D-013)
    // Falls back to client-side fabrication if endpoint / network fails.
    let task: Task | null = null;
    if (participantToken && online) {
      try {
        const r = await fetch("/api/retrieval-task/generate", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: `Bearer ${participantToken}`,
          },
          body: JSON.stringify({
            vocabularyId: word.id,
            word: word.word,
            context: word.defVi ?? "",
            retrievalType: rt,
          }),
        });
        if (r.ok) {
          const j = await r.json();
          const t = j?.task;
          if (t?.prompt) {
            task = {
              vocabularyId: word.id,
              word: word.word,
              retrievalType: rt,
              prompt: t.prompt,
              options: t.options,
              expectedAnswer: t.expectedAnswer ?? word.word,
              weightsVersion,
              featureVector,
            };
          }
        }
      } catch {
        // fall through to fabrication
      }
    }
    if (!task) {
      task = fabricateTaskFromWord(word, rt, weightsVersion, featureVector);
    }
    setCurrentTask(task);
    setTaskStartTs(performance.now());
    setFeedback(null);
  }, [participantToken, online]);

  // ── Policy mode: WHEN→WHAT→HOW qua /api/research/decide (D-017) ──────
  // Mỗi lượt gọi decide ghi 3 DecisionLog (WHEN/WHAT/HOW). ACIS trả "wait"
  // khi không còn mục đến hạn → kết thúc phiên. RPTS trả target R/P → map
  // tất định sang retrievalType d.
  const serveNext = useCallback(async () => {
    if (!participantToken) return;
    setError(null);
    const sched = new Date().toISOString();
    setScheduledAt(sched);

    let decision: any;
    try {
      const r = await fetch("/api/research/decide", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${participantToken}`,
          "x-session-id": sessionId,
        },
        body: JSON.stringify({}),
      });
      const j = await r.json().catch(() => null);
      if (r.status === 409) {
        // Thiếu ageGroup — hồ sơ enrol chưa đủ cho policy endpoint.
        setError("Hồ sơ nghiên cứu chưa đầy đủ (thiếu nhóm tuổi). Vui lòng enrol lại qua /research/consent.");
        setStatus("idle");
        return;
      }
      if (!r.ok || !j?.success) throw new Error(j?.message ?? `HTTP ${r.status}`);
      decision = j;
    } catch (e: any) {
      setError(e.message ?? "Không nhận được quyết định học tập.");
      return; // giữ status ready — effect sẽ không retry vì currentTask vẫn null?
      // NOTE: effect deps không đổi → không loop. User bấm thử lại bằng nút.
    }

    // ACIS "wait": không còn mục đến hạn → hết phiên.
    if (decision.what?.action !== "select" || !decision.what.selected) {
      setStatus("done");
      return;
    }

    const itemId: string = decision.what.selected.itemId;
    const target: "R" | "P" = decision.how?.target === "P" ? "P" : "R";
    const rt = mapTargetToRetrievalType(target, servedCount);

    // Lấy WordEntry đầy đủ (cache theo itemId; fetch ?ids= khi miss).
    let word = wordCacheRef.current.get(itemId);
    if (!word) {
      try {
        const r = await fetch(`/api/research/words?ids=${encodeURIComponent(itemId)}`, {
          headers: { Authorization: `Bearer ${participantToken}` },
        });
        const j = await r.json();
        word = (j.words ?? [])[0] as WordEntry | undefined;
        if (word) wordCacheRef.current.set(itemId, word);
      } catch { /* rơi xuống fallback bên dưới */ }
    }
    if (!word) {
      setError(`Không tải được dữ liệu từ ${itemId}.`);
      return;
    }

    // Provenance: gọi dart/schedule để lấy weightsVersion + featureVector
    // (retrievalType do RPTS quyết định — bỏ qua nextRetrievalType của DART).
    let weightsVersion = "default";
    let featureVector = [1, 0.4, 0.5, 0.5, 0.2, 0.5];
    try {
      const r = await fetch("/api/dart/schedule", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          vocabularyId: itemId,
          userId: participantToken,
          quality: 4,
          lastRetrievalType: rt,
        }),
      });
      const j = r.ok ? await r.json() : null;
      weightsVersion = j?.weightsVersion ?? "default";
      featureVector = j?.features?.featureVector ?? featureVector;
    } catch { /* offline — vẫn phục vụ với default provenance */ }

    const task = buildTaskFromBank(word, rt, weightsVersion, featureVector, servedCount);
    setCurrentTask(task);
    setTaskStartTs(performance.now());
    setFeedback(null);
  }, [participantToken, sessionId, servedCount]);

  // Auto-fetch task: demo → list cố định; policy → decide mỗi lượt.
  useEffect(() => {
    if (status !== "ready") return;
    if (mode === "demo" && wordIdx < words.length && !currentTask && !feedback) {
      fetchNextTask(words[wordIdx]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordIdx, status, mode, words, currentTask, feedback]);

  useEffect(() => {
    if (
      mode === "policy" && status === "ready" &&
      !currentTask && !feedback && servedCount < SESSION_CAP && online
    ) {
      serveNext();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, status, servedCount, currentTask, feedback, online, serveNext]);

  // ── Handle answer submission ──────────────────────────────────────────
  async function handleAnswer(text: string) {
    if (!currentTask) return;
    const recall = gradeAnswer(currentTask, text);
    setFeedback({ correct: recall, expected: currentTask.expectedAnswer });

    const now = Date.now();
    const elapsedMs = performance.now() - taskStartTs;
    const sub: PendingSubmission = {
      clientEventId: (typeof crypto !== "undefined" && (crypto as any).randomUUID)
        ? (crypto as any).randomUUID()
        : `${now}-${Math.random().toString(36).slice(2)}`,
      sessionId,
      vocabularyId: currentTask.vocabularyId,
      word: currentTask.word,
      retrievalType: currentTask.retrievalType,
      featureVector: currentTask.featureVector,
      taskPrompt: currentTask.prompt,
      servedWeightsVersion: currentTask.weightsVersion,
      scheduledAt,
      servedAt: new Date(taskStartTs).toISOString(),
      elapsedMs: Math.round(elapsedMs),
      recall,
      responseTimeMs: Math.round(elapsedMs),
      answerText: text,
    };
    submissionsRef.current.push(sub);

    // Always persist to IndexedDB first — durability before network
    try { await idbPut(sub); } catch {}
    setPendingCount((n) => n + 1);

    if (online && participantToken) {
      trySubmit(sub);
    }
  }

  async function trySubmit(sub: PendingSubmission) {
    try {
      const r = await fetch("/api/research/review", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${participantToken}`,
        },
        body: JSON.stringify(sub),
      });
      if (r.ok) {
        await idbDelete(sub.clientEventId);
        setPendingCount((n) => Math.max(0, n - 1));
      }
    } catch {
      // Stay in IndexedDB, retry later
    }
  }

  async function flushPending() {
    if (!participantToken) return;
    const list = await idbAll();
    for (const sub of list) {
      await trySubmit(sub as PendingSubmission);
    }
  }

  function advance() {
    setCurrentTask(null);
    setFeedback(null);
    if (mode === "policy") {
      if (servedCount + 1 >= SESSION_CAP) {
        setStatus("done");
      } else {
        setServedCount((c) => c + 1);
      }
      return;
    }
    if (wordIdx + 1 >= words.length) {
      setStatus("done");
    } else {
      setWordIdx((i) => i + 1);
    }
  }

  const doneCount = mode === "policy" ? servedCount : wordIdx;
  const totalCount = mode === "policy" ? SESSION_CAP : words.length;
  const progressPct = totalCount ? (doneCount / totalCount) * 100 : 0;

  // ═══════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════

  return (
    <DashboardLayout>
      <div className="max-w-2xl mx-auto p-6 space-y-5">
        {/* Top bar: progress + online + pending queue */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-4 rounded-full overflow-hidden"
               style={{ background: C.grayLight, border: `2px solid ${C.grayBorder}` }}>
            <div className="h-full transition-all duration-500"
                 style={{ width: `${progressPct}%`, background: `linear-gradient(90deg, ${C.green}, ${C.greenDark})` }} />
          </div>
          <div className="text-sm font-bold whitespace-nowrap" style={{ color: C.grayText }}>
            {Math.min(doneCount + (currentTask ? 1 : 0), totalCount)} / {totalCount}
          </div>
          <div className="text-xs px-2 py-1 rounded-full font-bold"
               style={{ background: online ? C.greenLight : C.yellowLight,
                        color: online ? C.greenDark : C.yellowDark,
                        border: `1px solid ${online ? C.green : C.yellow}` }}
               title={online ? "Đang online — bài nộp gửi ngay" : "Offline — bài lưu tạm, sẽ gửi khi có mạng"}>
            {online ? "Online" : "Offline"}
          </div>
          {pendingCount > 0 && (
            <div className="text-xs px-2 py-1 rounded-full font-bold"
                 style={{ background: C.yellowLight, color: C.yellowDark, border: `1px solid ${C.yellow}` }}>
              {pendingCount} chờ gửi
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-2xl p-3 flex items-center justify-between"
               style={{ background: C.redLight, border: `2px solid ${C.red}` }}>
            <span className="text-sm font-medium" style={{ color: C.redDark }}>{error}</span>
            <div className="flex gap-2">
              {mode === "policy" && status !== "done" && (
                <button onClick={() => { setError(null); serveNext(); }}
                        className="text-xs px-3 py-1 rounded-full font-bold"
                        style={{ background: C.blue, color: "white" }}>Thử lại</button>
              )}
              <button onClick={() => setError(null)}
                      className="text-xs px-3 py-1 rounded-full font-bold"
                      style={{ background: C.red, color: "white" }}>Đóng</button>
            </div>
          </div>
        )}

        {status === "loading" && (
          <div className="rounded-3xl p-10 text-center"
               style={{ background: "white", border: `2px solid ${C.grayBorder}` }}>
            <div className="text-lg" style={{ color: C.grayText }}>Đang tải danh sách từ…</div>
          </div>
        )}

        {mode === "policy" && status === "ready" && !online && !currentTask && (
          <div className="rounded-3xl p-8 text-center"
               style={{ background: C.yellowLight, border: `3px solid ${C.yellow}` }}>
            <div className="text-lg font-bold" style={{ color: C.yellowDark }}>
              Cần kết nối mạng để nhận bài học tiếp theo
            </div>
            <div className="text-sm mt-1" style={{ color: C.grayText }}>
              Bài đã trả lời vẫn được lưu an toàn trong máy.
            </div>
          </div>
        )}

        {status === "ready" && currentTask && !feedback && (
          <ReviewCard
            index={doneCount + 1}
            total={totalCount}
            prompt={currentTask.prompt}
            retrievalType={currentTask.retrievalType}
            options={currentTask.options}
            onAnswer={handleAnswer}
          />
        )}

        {feedback && currentTask && (
          <div className="rounded-3xl p-6"
               style={{ background: feedback.correct ? C.greenLight : C.yellowLight,
                        border: `3px solid ${feedback.correct ? C.green : C.yellow}` }}>
            <div className="text-2xl font-black mb-2" style={{ color: feedback.correct ? C.greenDark : C.yellowDark }}>
              {feedback.correct ? "Đúng!" : "Chưa đúng"}
            </div>
            <div className="text-sm" style={{ color: C.grayText }}>
              Đáp án: <b>{feedback.expected}</b>
            </div>
            <div className="mt-5 text-right">
              <BigButton onClick={advance} color="green" size="lg">
                {doneCount + 1 < totalCount ? "Từ tiếp →" : "Kết thúc"}
              </BigButton>
            </div>
          </div>
        )}

        {status === "done" && (
          <div className="rounded-3xl p-10 text-center"
               style={{ background: C.greenLight, border: `3px solid ${C.green}` }}>
            <div className="text-3xl font-black" style={{ color: C.greenDark }}>Hoàn tất phiên học!</div>
            <div className="text-sm mt-2" style={{ color: C.grayText }}>
              Đã học {doneCount} từ. {pendingCount > 0 ? `Còn ${pendingCount} bài đợi gửi khi có mạng.` : "Tất cả đã đồng bộ."}
            </div>
            <div className="mt-6">
              <BigButton onClick={() => {
                setWordIdx(0); setServedCount(0); setCurrentTask(null);
                setFeedback(null); setStatus("ready");
              }} color="blue" size="lg">
                Học phiên mới
              </BigButton>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Demo fallback data (used when no participant token — dev / preview mode)
// ═════════════════════════════════════════════════════════════════════════════

const DEMO_WORDS = [
  "resilient", "acknowledge", "contribute", "diverse", "sustainable",
  "collaborate", "innovate", "significant", "efficient", "adapt",
  "emerge", "enhance", "facilitate", "generate", "impact",
  "integrate", "maintain", "optimize", "prioritize", "utilize",
];
const DEMO_DEF_VI = [
  "kiên cường, dễ hồi phục", "thừa nhận", "đóng góp", "đa dạng", "bền vững",
  "hợp tác", "đổi mới", "quan trọng", "hiệu quả", "thích nghi",
  "xuất hiện, nổi lên", "tăng cường", "tạo điều kiện", "tạo ra", "tác động",
  "tích hợp", "duy trì", "tối ưu hoá", "ưu tiên", "sử dụng",
];
