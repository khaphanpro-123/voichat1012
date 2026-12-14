import { Schema } from "mongoose";

export const TeachingAttemptSchema = new Schema({
  classId: { type: Schema.Types.ObjectId, required: true, index: true, ref: "TeachingClass" },
  accountId: { type: Schema.Types.ObjectId, required: true, index: true, ref: "TeachingAccount" },
  lessonId: { type: Schema.Types.ObjectId, required: true, index: true, ref: "TeachingLesson" },
  score: { type: Number, required: true, min: 0 },
  total: { type: Number, required: true, min: 1 },
}, { timestamps: true });

TeachingAttemptSchema.index({ classId: 1, accountId: 1, lessonId: 1 }, { unique: true });
