import { notFound } from "next/navigation";
import { getAgeAssessment, publicAssessmentForm } from "@/lib/ageAssessments";
import Demo from "./preview";
export default function Page() {
  if (process.env.VERCEL_ENV !== "preview" && process.env.NODE_ENV !== "development") notFound();
  const forms = (["g7_9", "g11_12", "g15_16", "g18_19"] as const).flatMap(age =>
    (["A", "B", "C"] as const).map(stage => publicAssessmentForm(getAgeAssessment(age, stage))));
  return <Demo forms={forms} />;
}
