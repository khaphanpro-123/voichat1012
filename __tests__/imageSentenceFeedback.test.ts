import { readImageSentenceFeedback } from "@/lib/imageSentenceFeedback";
import { POST } from "@/app/api/image-vocabulary-learning/route";
import { callAI, parseJsonFromAI } from "@/lib/aiProvider";
import { getUserApiKeys } from "@/lib/getUserApiKey";
import { connectDB } from "@/lib/db";
import GrammarError from "@/app/models/GrammarError";

jest.mock("next/server", () => ({ NextResponse: {
  json: (body: any, options?: { status: number }) => ({ body, status: options?.status || 200 }),
} }));
jest.mock("@/lib/getUserApiKey", () => ({ getUserApiKeys: jest.fn() }));
jest.mock("@/lib/aiProvider", () => ({ callAI: jest.fn(), parseJsonFromAI: jest.fn() }));
jest.mock("@/lib/db", () => ({ connectDB: jest.fn() }));
jest.mock("@/app/models/GrammarError", () => ({ __esModule: true, default: {
  findOne: jest.fn(), create: jest.fn(),
} }));

const request = (sentence = "The dog runs in the park.") => ({ json: async () => ({
  action: "checkSentence", sentence, targetWord: "dog", userId: "synthetic-test-user",
}) }) as any;
const incorrect = { isCorrect: false, correctedSentence: "The dog runs.",
  errors: [{ type: "subject_verb_agreement", original: "run", corrected: "runs" }] };

describe("image sentence feedback: grading and persistence are separate", () => {
  const prior = process.env.PAID_AI_DISABLED;
  beforeEach(() => {
    jest.resetAllMocks();
    process.env.PAID_AI_DISABLED = "false";
    (getUserApiKeys as jest.Mock).mockResolvedValue({ openaiKey: "synthetic-only" });
    (callAI as jest.Mock).mockResolvedValue({ success: true, content: "synthetic-response" });
    (connectDB as jest.Mock).mockResolvedValue(undefined);
    (GrammarError.findOne as jest.Mock).mockResolvedValue(null);
    (GrammarError.create as jest.Mock).mockResolvedValue({ _id: "synthetic-id" });
  });
  afterAll(() => {
    if (prior === undefined) delete process.env.PAID_AI_DISABLED;
    else process.env.PAID_AI_DISABLED = prior;
  });

  it.each(["The dog runs in the park.", "Is the dog sleeping?"])(
    "does not mark '%s' wrong or saved when no-paid policy blocks checking", async sentence => {
      process.env.PAID_AI_DISABLED = "true";
      const response: any = await POST(request(sentence));
      expect(response.status).toBe(503);
      const feedback = readImageSentenceFeedback(false, response.body);
      expect(feedback.isCorrect).toBeNull();
      expect(feedback.savedErrorCount).toBe(0);
      expect(feedback.feedbackMessage).toContain("không phát sinh phí");
      expect(callAI).not.toHaveBeenCalled();
      expect(getUserApiKeys).not.toHaveBeenCalled();
      expect(connectDB).not.toHaveBeenCalled();
    });

  it("keeps a network failure ungraded", () => {
    expect(readImageSentenceFeedback(false, null).isCorrect).toBeNull();
  });
  it.each([
    { isCorrect: true, errors: [{ type: "spelling" }] },
    { isCorrect: false, errors: [] },
    { isCorrect: false, errors: [{ type: "parse_error" }] },
    { isCorrect: true, errors: [], vietnameseTranslation: { invalid: "object" } },
    { ...incorrect, errors: [{ type: "grammar", errorMessage: {} }] },
  ])("keeps contradictory or non-renderable output ungraded", data => {
    expect(readImageSentenceFeedback(true, { success: true, data }).isCorrect).toBeNull();
  });
  it("rejects malformed model output instead of recording a grammar error", async () => {
    (parseJsonFromAI as jest.Mock).mockReturnValue(null);
    const response: any = await POST(request());
    expect(response.status).toBe(502);
    expect(readImageSentenceFeedback(false, response.body).isCorrect).toBeNull();
    expect(connectDB).not.toHaveBeenCalled();
  });
  it("does not claim a failed database write was saved", async () => {
    (parseJsonFromAI as jest.Mock).mockReturnValue(incorrect);
    (connectDB as jest.Mock).mockRejectedValue(new Error("synthetic database unavailable"));
    const response: any = await POST(request("The dog run."));
    expect(response.body.persistence).toEqual({ status: "failed", savedErrorCount: 0 });
    const feedback = readImageSentenceFeedback(true, response.body);
    expect(feedback.isCorrect).toBe(false);
    expect(feedback.savedErrorCount).toBe(0);
    expect(feedback.feedbackMessage).toContain("chưa xác nhận lưu đầy đủ");
  });
  it("reports saved only after a successful history write", async () => {
    (parseJsonFromAI as jest.Mock).mockReturnValue(incorrect);
    const response: any = await POST(request("The dog run."));
    expect(GrammarError.create).toHaveBeenCalledTimes(1);
    expect(response.body.persistence).toEqual({ status: "saved", savedErrorCount: 1 });
    expect(readImageSentenceFeedback(true, response.body).savedErrorCount).toBe(1);
  });
  it("keeps correct sentences correct and does not create error history", async () => {
    (parseJsonFromAI as jest.Mock).mockReturnValue({ isCorrect: true, errors: [] });
    const response: any = await POST(request());
    expect(readImageSentenceFeedback(true, response.body).isCorrect).toBe(true);
    expect(response.body.persistence.status).toBe("not_needed");
    expect(GrammarError.create).not.toHaveBeenCalled();
  });
});
