import { Schema } from "mongoose";

export const TeachingClassSchema = new Schema({
  classCode: { type: String, required: true, unique: true, uppercase: true, trim: true, match: /^[A-Z0-9-]{8,24}$/ },
  grade: { type: Number, required: true, enum: [1, 2, 3, 4, 6, 7, 8, 9] },
  maxStudents: { type: Number, required: true, min: 1, max: 39 },
  active: { type: Boolean, default: false },
  writeVersion: { type: Number, default: 0 },
  deletionAudit: {
    requestedBy: { type: Schema.Types.ObjectId, ref: "TeachingAccount" },
    requestedAt: Date,
    verifiedAt: Date,
    status: { type: String, enum: ["verification_pending", "verification_failed", "verified"] },
    attemptsDeleted: { type: Number, min: 0 },
    studentAccountsDeleted: { type: Number, min: 0 },
  },
}, { timestamps: true, collection: "teachingclasses" });
