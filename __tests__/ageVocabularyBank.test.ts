import { readFileSync } from "fs";
import { join } from "path";
import { getAgeVocabulary, getAgeVocabularyById, getAllAgeVocabulary, type AgeVocabularyGroup } from "@/lib/ageVocabularyBank";
// Assessment imports belong ONLY to this offline integrity test, not the
// runtime practice module, so delivering practice does not expose test keys.
import { getAgeAssessment } from "@/lib/ageAssessments";

const groups: AgeVocabularyGroup[] = ["g7_9", "g11_12", "g15_16", "g18_19"];
test("24 distinct authored drafts remain pending and unclassified", () => {
  const all = getAllAgeVocabulary();
  expect(all).toHaveLength(24);
  expect(new Set(all.map(item => item.id)).size).toBe(24);
  expect(new Set(all.map(item => item.senseId)).size).toBe(24);
  for (const item of all) {
    expect(item.approvalStatus).toBe("pending"); expect(item.cefrBand).toBe("unclassified");
    expect(item.source).toBe("authored_draft"); expect(item.id).toBe(item.targetId);
    expect(item.senseId).not.toBe(item.id); expect(item.materialVersion).toBe("age-vocabulary-draft@1.0.0");
  }
});

test.each(groups)("%s practice entries match exact assessment target identities and senses in every stage", group => {
  const entries = getAgeVocabulary(group);
  expect(entries).toHaveLength(6);
  for (const stage of ["A", "B", "C"] as const) {
    const form = getAgeAssessment(group, stage);
    expect(entries.map(item => item.id)).toEqual(form.items.map(item => item.targetId));
    for (const [index, entry] of entries.entries()) {
      expect(entry.word).toBe(form.items[index].targetWord);
      expect(entry.viDefinition).toBe(form.items[index].targetSense);
      expect(entry.ageGroup).toBe(group);
      expect(entry.id.startsWith(group + "-word-")).toBe(true);
    }
  }
});

test.each(groups)("%s practice has independent sentences with target words and distinct distractors", group => {
  for (const entry of getAgeVocabulary(group)) {
    expect(entry.definition.trim().length).toBeGreaterThan(10);
    expect(["n", "v", "adj", "adv"]).toContain(entry.partOfSpeech);
    expect(entry.distractors).toHaveLength(3);
    expect(new Set(entry.distractors).size).toBe(3);
    expect(entry.distractors).not.toContain(entry.definition);
    expect(entry.sentences.length).toBeGreaterThanOrEqual(2);
    expect(new Set(entry.sentences).size).toBe(entry.sentences.length);
    for (const sentence of entry.sentences) {
      expect(sentence.toLowerCase()).toMatch(new RegExp(`\\b${entry.word}\\b`));
      for (const stage of ["A", "B", "C"] as const) {
        for (const item of getAgeAssessment(group, stage).items) {
          expect(sentence).not.toBe(item.prompt);
          expect(item.prompt.toLowerCase()).not.toContain(sentence.toLowerCase());
        }
      }
    }
  }
});

test("age isolation and unknown IDs fail without silently using another bank", () => {
  for (const group of groups) {
    const entries = getAgeVocabulary(group);
    for (const other of groups.filter(g => g !== group)) {
      expect(entries.some(item => getAgeVocabulary(other).some(x => x.id === item.id))).toBe(false);
    }
  }
  expect(getAgeVocabularyById("g7_9-word-1")?.word).toBe("cat");
  expect(getAgeVocabularyById("w_001")).toBeUndefined();
  expect(getAgeVocabularyById("unknown")).toBeUndefined();
  expect(() => getAgeVocabulary("unknown" as AgeVocabularyGroup)).toThrow(/Unknown/);
});

test("caller mutation cannot change future bank reads", () => {
  const item = getAgeVocabulary("g7_9")[0];
  item.word = "changed"; item.sentences[0] = "changed"; item.distractors[0] = "changed";
  expect(getAgeVocabulary("g7_9")[0].word).toBe("cat");
  expect(getAgeVocabularyById(item.id)?.sentences[0]).not.toBe("changed");
  expect(getAllAgeVocabulary()[0].distractors[0]).not.toBe("changed");
});

test("practice runtime has no dependency on assessment implementation or keys", () => {
  const source = readFileSync(join(process.cwd(), "lib/ageVocabularyBank.ts"), "utf8");
  expect(source).not.toMatch(/from\s+["'][^"']*ageAssessments/);
  expect(source).not.toMatch(/require\([^)]*ageAssessments/);
  expect(source).not.toMatch(/answerKey|acceptedResponses/);
});
