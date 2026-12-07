const connectDB = jest.fn();
const generateRetrievalTask = jest.fn();
jest.mock("@/lib/db", () => ({ connectDB: (...args: unknown[]) => connectDB(...args) }));
jest.mock("@/lib/retrievalTaskGenerator", () => ({ generateRetrievalTask: (...args: unknown[]) => generateRetrievalTask(...args) }));

import { POST as enrol } from "@/app/api/research/enrol/route";
import { POST as schedule } from "@/app/api/research/schedule/route";
import { POST as review } from "@/app/api/research/review/route";

describe("unsafe legacy research routes stay closed even if flag is set", () => {
  const prior = process.env.DART_RESEARCH_ENABLED;
  const priorV1 = process.env.DART_RESEARCH_V1_ENABLED;
  afterAll(() => {
    if (prior === undefined) delete process.env.DART_RESEARCH_ENABLED;
    else process.env.DART_RESEARCH_ENABLED = prior;
    if (priorV1 === undefined) delete process.env.DART_RESEARCH_V1_ENABLED;
    else process.env.DART_RESEARCH_V1_ENABLED = priorV1;
  });
  it.each([["enrol", enrol], ["schedule", schedule], ["review", review]])(
    "%s returns 404 before parsing request, DB or AI", async (_name, handler) => {
      process.env.DART_RESEARCH_ENABLED = "true";
      process.env.DART_RESEARCH_V1_ENABLED = "true";
      connectDB.mockClear();
      generateRetrievalTask.mockClear();
      const request = { json: jest.fn(() => { throw new Error("must not parse"); }),
        headers: { get: jest.fn(() => "Bearer VALID") } };
      const result = await handler(request as never);
      expect(result.status).toBe(404);
      expect(request.json).not.toHaveBeenCalled();
      expect(request.headers.get).not.toHaveBeenCalled();
      expect(connectDB).not.toHaveBeenCalled();
      expect(generateRetrievalTask).not.toHaveBeenCalled();
    }
  );
});
