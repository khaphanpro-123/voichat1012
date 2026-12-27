import { getWordById, type WordEntry } from "./wordBank";
import { getAgeVocabulary, getAgeVocabularyById, type AgeVocabularyEntry, type AgeVocabularyGroup } from "./ageVocabularyBank";
export type ResearchVocabularyEntry = WordEntry | AgeVocabularyEntry;
export function getResearchWordById(id: string): ResearchVocabularyEntry | undefined { return getAgeVocabularyById(id) ?? getWordById(id); }
export function getResearchWordsForAge(group: string): AgeVocabularyEntry[] { return getAgeVocabulary(group as AgeVocabularyGroup); }
export function publicResearchWord(word: ResearchVocabularyEntry) {
  // Practice content is released only after approval and authorized allocation;
  // never include teacher-only assessment keys or approval credentials.
  const { pilotRemovalReason: _removed, ...shown } = word;
  return shown;
}
