import type { ResearchVocabularyEntry } from "./researchVocabulary";
import type { ApprovedTask } from "./materialApproval";
/** Authored template proposals only. Teacher must review before approving. */
export function draftPracticeTasks(word:ResearchVocabularyEntry):ApprovedTask[]{
  const escaped=word.word.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  return [
    {type:0,prompt:`In this practice example, what does “${word.word}” mean? ${word.sentences[0]}`,options:[word.definition,...word.distractors],expectedAnswer:word.definition},
    {type:1,prompt:word.sentences[0].replace(new RegExp(escaped,"gi"),"____"),expectedAnswer:word.word},
    {type:2,prompt:`Write one new sentence using “${word.word}” with this meaning: ${word.definition}. Use a situation different from the example: ${word.sentences[0]}`,expectedAnswer:word.sentences[1]},
    {type:3,prompt:`Restate this practice example using “${word.word}”: ${word.sentences[1]}`,expectedAnswer:word.sentences[1]},
  ];
}
