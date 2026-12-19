import { Schema } from "mongoose";

const TeachingQuestionSchema = new Schema({
  prompt: { type: String, required: true, maxlength: 300 },
  options: { type: [String], required: true, validate: [(v: string[]) => v.length === 4, "Four options required"] },
  correctIndex: { type: Number, required: true, min: 0, max: 3 },
  targetWord: { type: String, maxlength: 80 },
  instructionVi: { type: String, maxlength: 300 },
  instructionEn: { type: String, maxlength: 300 },
  feedbackVi: { type: String, maxlength: 300 },
  feedbackEn: { type: String, maxlength: 300 },
}, { _id: false });

export const TeachingLessonSchema = new Schema({
  classId: { type: Schema.Types.ObjectId, required: true, index: true, ref: "TeachingClass" },
  createdBy: { type: Schema.Types.ObjectId, required: true, ref: "TeachingAccount" },
  title: { type: String, required: true, maxlength: 120 },
  lessonKind: { type: String, enum: ["quiz", "bilingual-vocabulary"], default: "quiz" },
  instructionLanguage: { type: String, enum: ["vi", "en"] },
  questions: { type: [TeachingQuestionSchema], required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });
