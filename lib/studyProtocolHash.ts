import { createHash } from "crypto";
import type { StudyProtocolManifest } from "./studyProtocol";
function canonical(v: unknown): string { if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`; if (v && typeof v === "object") return `{${Object.entries(v).sort(([a],[b]) => a.localeCompare(b)).map(([k,x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`; return JSON.stringify(v); }
export function hashStudyProtocol(manifest: StudyProtocolManifest): string { return createHash("sha256").update(canonical(manifest)).digest("hex"); }
