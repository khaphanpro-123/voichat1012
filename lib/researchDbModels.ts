// lib/researchDbModels.ts
//
// Model bindings cho research DB (viettalk_research), tách khỏi production
// `viettalk` DB. Tái sử dụng Schema đã định nghĩa trong app/models/* nhưng
// đăng ký trên research connection — collection names giữ nguyên
// (participants, reviewlogs, decisionlogs, ...).
//
// Tại sao cần: mọi route /api/research/* trước đây dùng connectDB() +
// mongoose.model mặc định → ghi vào production DB, làm export_logs/dq_check
// (đọc viettalk_research) mãi mãi rỗng. File này là điểm nối duy nhất —
// route nào cần data nghiên cứu thì lấy model ở đây, KHÔNG import
// app/models/* trực tiếp.
//
// Lưu ý: ReviewLog tồn tại ở CẢ HAI DB — app routes (vocabulary-review,
// dart/schedule, context-transfer) vẫn đọc/ghi bản production; research
// routes đọc/ghi bản research. Đây là chủ đích: log ôn tập của RCT không
// lẫn với log SRS người dùng thường.

import { connectResearchDB } from "./researchDb";
import mongoose, { type Connection, type Model } from "mongoose";

import ParticipantModel from "@/app/models/Participant";
import ReviewLogModel from "@/app/models/ReviewLog";
import DecisionLogModel from "@/app/models/DecisionLog";
import PretestSubmissionModel from "@/app/models/PretestSubmission";
import TestResultModel from "@/app/models/TestResult";
import JudgeScoreModel from "@/app/models/JudgeScore";
import FamiliarityResponseModel from "@/app/models/FamiliarityResponse";
import ResearchDecisionReceiptModel from "@/app/models/ResearchDecisionReceipt";
import ResearchSm2StateModel from "@/app/models/ResearchSm2State";
import ResearchTimingStateModel from "@/app/models/ResearchTimingState";

export interface ResearchModels {
  Participant: typeof ParticipantModel;
  // Research ReviewLog dùng vocabularyId = String (word-bank id "w_051"),
  // KHÔNG phải ObjectId như bản app — word bank không phải collection Vocabulary.
  ReviewLog: Model<any>;
  DecisionLog: typeof DecisionLogModel;
  PretestSubmission: typeof PretestSubmissionModel;
  TestResult: typeof TestResultModel;
  JudgeScore: typeof JudgeScoreModel;
  FamiliarityResponse: typeof FamiliarityResponseModel;
  ResearchDecisionReceipt: typeof ResearchDecisionReceiptModel;
  ResearchSm2State: typeof ResearchSm2StateModel;
  ResearchTimingState: typeof ResearchTimingStateModel;
}

/**
 * Schema riêng cho ReviewLog phía research: giống hệt app/models/ReviewLog.ts
 * trừ `vocabularyId` là String (chấp nhận "w_051" … "w_060" của word bank).
 * Tách DB nên không ảnh hưởng app SRS đang dùng ObjectId ref Vocabulary.
 */
function buildResearchReviewLogSchema(): mongoose.Schema {
  const base = ReviewLogModel.schema;
  const paths: Record<string, any> = { ...base.obj };
  paths.vocabularyId = { type: String, required: true, index: true };
  const schema = new mongoose.Schema(paths, {
    ...(base.options as any),
    collection: "reviewlogs",
  });
  // Copy compound indexes định nghĩa ngoài schema; single-field indexes đã
  // được path `index: true` tự sinh — copy lại sẽ bị Mongoose cảnh báo duplicate.
  for (const [spec, opts] of base.indexes()) {
    if (Object.keys(spec).length > 1) schema.index(spec, opts);
  }
  return schema;
}

let researchReviewLogSchema: mongoose.Schema | null = null;

/**
 * Trả về các model đã bind vào research connection. Gọi sau
 * `await connectResearchDB()` (hàm này tự connect nếu chưa).
 * Model được cache trên connection — gọi nhiều lần an toàn.
 */
export async function getResearchModels(): Promise<ResearchModels> {
  const conn: Connection = await connectResearchDB();

  const bind = <T>(name: string, base: { schema: any }): T => {
    // conn.model(name, schema) trả model mới bind vào research conn;
    // nếu đã đăng ký thì trả bản có sẵn (mongoose cache theo conn).
    return (conn.models[name] ??
      conn.model(name, base.schema)) as unknown as T;
  };

  if (!researchReviewLogSchema) {
    researchReviewLogSchema = buildResearchReviewLogSchema();
  }

  return {
    Participant: bind("Participant", ParticipantModel),
    // Tên model riêng ("ResearchReviewLog") để tránh đụng cache conn.models
    // của bản app-schema nếu connection đã bind "ReviewLog" từ trước;
    // collection vẫn là "reviewlogs" (xem schema options ở trên).
    ReviewLog: (conn.models.ResearchReviewLog ??
      conn.model("ResearchReviewLog", researchReviewLogSchema)) as unknown as Model<any>,
    DecisionLog: bind("DecisionLog", DecisionLogModel),
    PretestSubmission: bind("PretestSubmission", PretestSubmissionModel),
    TestResult: bind("TestResult", TestResultModel),
    JudgeScore: bind("JudgeScore", JudgeScoreModel),
    FamiliarityResponse: bind("FamiliarityResponse", FamiliarityResponseModel),
    ResearchDecisionReceipt: bind("ResearchDecisionReceipt", ResearchDecisionReceiptModel),
    ResearchSm2State: bind("ResearchSm2State", ResearchSm2StateModel),
    ResearchTimingState: bind("ResearchTimingState", ResearchTimingStateModel),
  };
}
