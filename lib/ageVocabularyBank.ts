/** Original authored practice drafts. Teacher review is required for each
 * word–sense, age group and task. Group labels are design choices, not tested
 * reading levels or CEFR classifications. Assessment keys are never imported.
 */
import type { WordEntry } from "./wordBank";

export type AgeVocabularyGroup = "g7_9" | "g11_12" | "g15_16" | "g18_19";
export type AgeVocabularyEntry = Omit<WordEntry, "cefrBand"> & {
  ageGroup: AgeVocabularyGroup; senseId: string; materialVersion: string;
  approvalStatus: "pending"; cefrBand: "unclassified";
  source: "authored_draft"; targetId: string;
};
export const AGE_VOCABULARY_VERSION = "age-vocabulary-draft@1.0.0";
const GROUPS: AgeVocabularyGroup[] = ["g7_9", "g11_12", "g15_16", "g18_19"];
type Draft = Pick<AgeVocabularyEntry, "word" | "partOfSpeech" | "definition" | "viDefinition" | "distractors" | "sentences">;

const DRAFTS: Record<AgeVocabularyGroup, Draft[]> = {
  g7_9: [
    { word: "cat", partOfSpeech: "n", definition: "a small pet animal that says meow", viDefinition: "con mèo",
      distractors: ["a large animal that gives milk", "a small animal with feathers and wings", "an animal that lives in water and has fins"],
      sentences: ["The cat drinks from a little bowl.", "Our cat has a long black tail."] },
    { word: "dog", partOfSpeech: "n", definition: "a pet animal that barks", viDefinition: "con chó",
      distractors: ["an animal that lays eggs and quacks", "an animal with a shell that moves slowly", "a small animal that says meow"],
      sentences: ["The dog brings a stick to Mai.", "My dog has two small ears."] },
    { word: "red", partOfSpeech: "adj", definition: "having the colour of a ripe strawberry", viDefinition: "màu đỏ",
      distractors: ["having the colour of grass", "having the colour of fresh snow", "having the colour of a ripe banana"],
      sentences: ["Dad puts a red ribbon on the box.", "I draw a red heart for Mum."] },
    { word: "blue", partOfSpeech: "adj", definition: "having the colour of a clear daytime sky", viDefinition: "màu xanh dương",
      distractors: ["having the colour of an orange", "having the colour of dark coal", "having the colour of green leaves"],
      sentences: ["There is a blue fish in the tank.", "Hoa paints the little boat blue."] },
    { word: "jump", partOfSpeech: "v", definition: "to push yourself off the ground with your feet", viDefinition: "nhảy lên khỏi mặt đất bằng chân",
      distractors: ["to lie down and rest", "to move slowly on your hands and knees", "to make marks with a pencil"],
      sentences: ["I can jump over the rope.", "The children jump to the music."] },
    { word: "sit", partOfSpeech: "v", definition: "to rest your body on a chair or another surface with your back upright", viDefinition: "ngồi",
      distractors: ["to move quickly on your feet", "to reach up with both hands", "to close a door with your hand"],
      sentences: ["We sit on the mat to sing.", "Please sit beside your sister on the bus."] },
  ],
  g11_12: [
    { word: "river", partOfSpeech: "n", definition: "a large natural flow of water across land", viDefinition: "dòng sông",
      distractors: ["a deep hole dug for drinking water", "a tall area of land above the surroundings", "a path built for cars and buses"],
      sentences: ["The river begins high in the mountains.", "After the storm, the river carries brown water past the farms."] },
    { word: "garden", partOfSpeech: "n", definition: "an area of land where people grow flowers or other plants", viDefinition: "khu vườn trồng cây hoặc hoa",
      distractors: ["a room used for cooking meals", "a building where people borrow books", "a paved area used to park vehicles"],
      sentences: ["Butterflies visit the garden behind our house.", "My uncle makes a small garden beside the fence."] },
    { word: "borrow", partOfSpeech: "v", definition: "to take and use something temporarily, intending to return it", viDefinition: "mượn và sẽ trả lại",
      distractors: ["to give something away forever", "to pay money to own something", "to break something into smaller parts"],
      sentences: ["I can borrow my cousin's raincoat for the afternoon.", "We borrow a camera from Aunt Lan and take it back on Monday."] },
    { word: "carry", partOfSpeech: "v", definition: "to hold and move something from one place to another", viDefinition: "mang hoặc xách vật từ nơi này sang nơi khác",
      distractors: ["to leave something in its original place", "to measure how much something weighs", "to hide an object so nobody can find it"],
      sentences: ["The volunteers carry bottles of water to the runners.", "Nam helps carry a basket of oranges from the tree to the kitchen."] },
    { word: "helpful", partOfSpeech: "adj", definition: "willing to give help, or useful in making a task easier", viDefinition: "sẵn lòng hoặc có ích trong việc giúp đỡ",
      distractors: ["unwilling to share anything", "causing more confusion in a task", "difficult to reach from the ground"],
      sentences: ["The helpful assistant packs the shopping for an older customer.", "A picture of each step is helpful when we make a paper model."] },
    { word: "quiet", partOfSpeech: "adj", definition: "making little or no noise", viDefinition: "yên tĩnh, ít tiếng ồn",
      distractors: ["making a loud repeated sound", "filled with bright colourful lights", "moving at a very high speed"],
      sentences: ["The village road is quiet early on Sunday.", "We find a quiet corner of the museum away from the busy entrance."] },
  ],
  g15_16: [
    { word: "protect", partOfSpeech: "v", definition: "to keep someone or something safe from harm", viDefinition: "bảo vệ khỏi nguy hại",
      distractors: ["to put something in greater danger", "to find an object's exact weight", "to move an object to a different shelf"],
      sentences: ["Thick gloves protect your hands when you handle rough wood.", "The museum uses curtains to protect old paintings from strong sunlight during the hottest part of the day."] },
    { word: "reduce", partOfSpeech: "v", definition: "to make an amount or level smaller", viDefinition: "làm giảm số lượng hoặc mức độ",
      distractors: ["to make an amount larger", "to keep an amount exactly unchanged", "to divide objects into categories"],
      sentences: ["Cycling to nearby shops can reduce fuel use.", "The drama club will reduce the length of its rehearsal so everyone can catch the last bus home."] },
    { word: "compare", partOfSpeech: "v", definition: "to examine things in order to find similarities and differences", viDefinition: "so sánh để nhận ra điểm giống và khác",
      distractors: ["to join separate parts into one object", "to choose without examining alternatives", "to remove all written information"],
      sentences: ["We compare the prices of three tents before buying one.", "The students compare two newspaper photographs and discuss how each photographer shows the same event from a different angle."] },
    { word: "suggest", partOfSpeech: "v", definition: "to put forward an idea for someone to consider", viDefinition: "đề xuất một ý tưởng để cân nhắc",
      distractors: ["to demand an action without allowing a choice", "to describe only an event from the past", "to remove an idea from a list without explanation"],
      sentences: ["I suggest adding a map to the invitation.", "During the design meeting, the artist may suggest a different colour scheme to make the poster easier to read."] },
    { word: "reliable", partOfSpeech: "adj", definition: "able to be trusted or depended on", viDefinition: "đáng tin cậy, có thể trông cậy",
      distractors: ["likely to fail without warning", "recently invented and not yet named", "very difficult to carry alone"],
      sentences: ["A reliable alarm helps the baker begin work on time.", "The camping group needs a reliable water filter because it will spend several days far from the nearest town."] },
    { word: "aware", partOfSpeech: "adj", definition: "knowing about or noticing a particular fact or situation", viDefinition: "biết hoặc nhận thức về một điều",
      distractors: ["unable to remember any recent event", "unwilling to listen to another person", "able to run farther than other people"],
      sentences: ["I am aware that the shop closes early today.", "The visitors become aware of the fragile coral when the guide explains why they must not touch the reef."] },
  ],
  g18_19: [
    { word: "evaluate", partOfSpeech: "v", definition: "to judge quality or value using relevant criteria", viDefinition: "đánh giá chất lượng hoặc giá trị dựa trên tiêu chí",
      distractors: ["to repeat a passage exactly as written", "to conceal evidence from other people", "to list words in alphabetical order"],
      sentences: ["The chef will evaluate the dishes for flavour and presentation.", "Before renewing the service contract, the library will evaluate how well the supplier meets agreed delivery and maintenance standards."] },
    { word: "justify", partOfSpeech: "v", definition: "to support a decision or position with reasons or evidence", viDefinition: "đưa ra lý do hoặc bằng chứng để bảo vệ một lựa chọn",
      distractors: ["to change a decision without explaining it", "to count the words in a paragraph", "to describe a subject with a single label"],
      sentences: ["The architect must justify removing the old staircase.", "In her letter, the club treasurer will justify renting a larger venue by explaining the expected attendance and access needs."] },
    { word: "allocate", partOfSpeech: "v", definition: "to assign resources to a particular person, task or purpose", viDefinition: "phân bổ nguồn lực cho một mục đích",
      distractors: ["to use resources without deciding their purpose", "to count resources after they have all been used", "to refuse every request for help"],
      sentences: ["The hospital will allocate more rooms to the vaccination clinic.", "At the start of the festival, the coordinator will allocate equipment to each activity according to the number of visitors expected."] },
    { word: "maintain", partOfSpeech: "v", definition: "to keep a condition or level continuing over time", viDefinition: "duy trì một trạng thái hoặc mức độ",
      distractors: ["to bring a continuing activity to an end", "to replace something with its opposite", "to record a single event without following it up"],
      sentences: ["Daily practice helps musicians maintain their playing skills.", "The aquarium staff check the tanks each morning to maintain suitable water conditions for the fish throughout the year."] },
    { word: "plausible", partOfSpeech: "adj", definition: "seeming reasonable or possibly true", viDefinition: "có vẻ hợp lý hoặc có thể đúng",
      distractors: ["obviously impossible under the known conditions", "certainly true without needing any evidence", "unrelated to the subject being discussed"],
      sentences: ["A loose cable is a plausible cause of the missing sound.", "The detective considers it plausible that the open gate allowed the animal to escape, but still needs supporting evidence."] },
    { word: "consistent", partOfSpeech: "adj", definition: "remaining steady or following the same pattern across occasions", viDefinition: "nhất quán hoặc ổn định qua các lần",
      distractors: ["changing unpredictably on every occasion", "occurring once and never happening again", "different from all available examples"],
      sentences: ["The café is known for its consistent service.", "A consistent daily routine helps the athlete balance training, rest and study without frequently changing the order of important activities."] },
  ],
};

export function getAgeVocabulary(ageGroup: AgeVocabularyGroup): AgeVocabularyEntry[] {
  if (!GROUPS.includes(ageGroup)) throw new Error("Unknown vocabulary age group");
  return DRAFTS[ageGroup].map((entry, index) => {
    const id = `${ageGroup}-word-${index + 1}`;
    return { ...entry, distractors: [...entry.distractors], sentences: [...entry.sentences],
      id, targetId: id, senseId: `${id}-sense-1`, ageGroup,
      materialVersion: AGE_VOCABULARY_VERSION, approvalStatus: "pending",
      cefrBand: "unclassified", source: "authored_draft" };
  });
}
export function getAgeVocabularyById(id: string): AgeVocabularyEntry | undefined {
  return getAllAgeVocabulary().find(item => item.id === id);
}
export function getAllAgeVocabulary(): AgeVocabularyEntry[] {
  return GROUPS.flatMap(getAgeVocabulary);
}
