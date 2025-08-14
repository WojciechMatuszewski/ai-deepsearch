import type { Message } from "ai";
import { evalite } from "evalite";
import { env } from "~/env";
import { ciData } from "~/evals/data/ci";
import { devData } from "~/evals/data/dev";
import { regressionData } from "~/evals/data/regression";
import { FactualityScorer } from "~/evals/scorer/factuality";
import { ContainsLinksScorer } from "~/evals/scorer/links";
import { RelevancyScorer } from "~/evals/scorer/relevancy";
import { askDeepSearch } from "~/server/llm/llm";

const evalData = devData;
if (env.EVAL_DATASET === "ci") {
  evalData.push(...ciData);
} else if (env.EVAL_DATASET === "regression") {
  evalData.push(...ciData, ...regressionData);
}

evalite("Deep Search Eval", {
  data: () => {
    return [{ input: "What is the capital of France?", expected: "Paris" }];
  },
  task: async (input) => {
    const message: Message = {
      content: input,
      id: "1",
      role: "user",
    };
    return askDeepSearch({
      messages: [message],
      currentDate: new Date().toISOString(),
    });
  },
  scorers: [FactualityScorer, ContainsLinksScorer, RelevancyScorer],
});
