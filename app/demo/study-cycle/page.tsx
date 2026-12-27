import {notFound} from "next/navigation";
import {getAllAgeVocabulary} from "@/lib/ageVocabularyBank";
import {getAgeAssessment,publicAssessmentForm} from "@/lib/ageAssessments";
import {materialHash} from "@/lib/materialApproval";
import Preview from "./preview";
export default function Page(){
 if(process.env.VERCEL_ENV!=="preview"&&process.env.NODE_ENV!=="development")notFound();
 const banks=getAllAgeVocabulary(), groups=["g7_9","g11_12","g15_16","g18_19"] as const;
 return <Preview assets={{banks,forms:groups.flatMap(g=>(["A","B","C"] as const).map(s=>publicAssessmentForm(getAgeAssessment(g,s)))),hashes:Object.fromEntries(banks.map(w=>[w.id,materialHash(w)]))}}/>;
}
