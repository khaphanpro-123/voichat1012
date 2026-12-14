import { Schema } from "mongoose";

// Separate collection: no email, legal name, research code or research consent.
export const TeachingAccountSchema = new Schema({
  classId: { type: Schema.Types.ObjectId, ref: "TeachingClass", required: true, index: true },
  accountCode: { type: String, required: true, uppercase: true, trim: true, match: /^[A-Z0-9-]{2,16}$/ },
  secretHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["student", "teacher"], required: true },
  active: { type: Boolean, default: false },
}, { timestamps: true, collection: "teachingaccounts" });
TeachingAccountSchema.index({ classId: 1, accountCode: 1 }, { unique: true });
