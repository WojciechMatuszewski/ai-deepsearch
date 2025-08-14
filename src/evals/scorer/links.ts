import { createScorer } from "evalite";
import { Marked } from "marked";

export const ContainsLinksScorer = createScorer<string, string, string>({
  name: "Contains Links",
  description: "Checks if the output contains links",
  scorer: async ({ output }) => {
    let hasLinks = false;
    const marked = new Marked({
      walkTokens(token) {
        if (token.type === "link") {
          hasLinks = true;
        }
      },
    });

    await marked.parse(output);

    if (hasLinks) {
      return 1;
    }

    return 0;
  },
});
