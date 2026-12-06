import { notFound } from "next/navigation";
import TeachingDecisionOperatorForm from "./TeachingDecisionOperatorForm";
import { teachingDecisionsEnabled } from "@/lib/teachingDecisionRules";

export const dynamic = "force-dynamic";

export default function TeachingDecisionOperatorPage() {
  if (!teachingDecisionsEnabled()) notFound();
  return <TeachingDecisionOperatorForm />;
}
