import { NextResponse } from "next/server";
/** Legacy forms have no age-specific whole-form approval yet. Never silently filter a test. */
export function unreviewedForm() {
  return NextResponse.json({ success: false, code: "form_review_required", message: "This assessment form requires teacher review for its age group before use." }, { status: 409 });
}
