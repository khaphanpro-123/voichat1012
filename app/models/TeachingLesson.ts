import { Schema } from "mongoose";

const TeachingQuestionSchema = new Schema({
  prompt: { type: String, required: true, maxlength: 300 },
  options: { type: [String], required: true, validate: [(v: string[]) => v.length === 4, "Four options required"] },
  correctIndex: { type: Number, required: true, min: 0, max: 3 },
}, { _id: false });

export const TeachingLessonSchema = new Schema({
  classId: { type: Schema.Types.ObjectId, required: true, index: true, ref: "TeachingClass" },
  createdBy: { type: Schema.Types.ObjectId, required: true, ref: "TeachingAccount" },
  title: { type: String, required: true, maxlength: 120 },
  questions: { type: [TeachingQuestionSchema], required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });
