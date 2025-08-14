import { generateText, type TelemetrySettings } from "ai";
import { env } from "~/env";
import { fastModel } from "~/model";
import { searchSerper } from "~/serper";
import { withTracing } from "~/server/hooks";
import type { SystemContext, SearchResult } from "~/server/llm/context";
import { scrapeWebsites } from "~/server/llm/lib/scrape";
import { cacheWithRedis } from "~/server/redis/redis";

export const searchWeb = withTracing(
  async (
    {
      ctx,
      query,
    }: {
      ctx: SystemContext;
      query: string;
    },
    {
      telemetry,
    }: {
      telemetry: TelemetrySettings;
    },
  ) => {
    const serperResults = await searchSerper(
      { q: query, num: env.SEARCH_RESULTS_COUNT },
      undefined,
    );

    const urls = serperResults.organic.map(({ link }) => {
      return link;
    });

    const scrappedUrls = await scrapeWebsites({ urls });

    const pendingSearches = serperResults.organic.map<Promise<SearchResult>>(
      async ({ link, snippet, title, date }) => {
        const scrappedUrl = scrappedUrls.find((result) => {
          return result.url === link;
        });

        if (!scrappedUrl) {
          return { content: "UNKNOWN", date, query, snippet, title, url: link };
        }

        const summarizedURL = await summarizeURL(
          {
            url: link,
            content: scrappedUrl.content,
          },
          { telemetry },
        );

        return {
          content: summarizedURL,
          date,
          query,
          snippet,
          title,
          url: link,
        };
      },
    );
    const searches = await Promise.all(pendingSearches);

    ctx.reportSearches(searches);

    return searches;
  },
  {
    name: "searchWeb",
    transformArgs({ query }) {
      return { query };
    },
    transformOutput() {
      return null;
    },
  },
);

export const summarizeURL = cacheWithRedis(
  withTracing(
    async (
      {
        url,
        content,
      }: {
        url: string;
        content: string;
      },
      { telemetry }: { telemetry: TelemetrySettings },
    ) => {
      const { text } = await generateText({
        model: fastModel,
        experimental_telemetry: telemetry,
        system: `You are a research extraction specialist. Given a research topic and raw web content, create a thoroughly detailed synthesis as a cohesive narrative that flows naturally between key concepts.

Extract the most valuable information related to the research topic, including relevant facts, statistics, methodologies, claims, and contextual information. Preserve technical terminology and domain-specific language from the source material.

Structure your synthesis as a coherent document with natural transitions between ideas. Begin with an introduction that captures the core thesis and purpose of the source material. Develop the narrative by weaving together key findings and their supporting details, ensuring each concept flows logically to the next.

Integrate specific metrics, dates, and quantitative information within their proper context. Explore how concepts interconnect within the source material, highlighting meaningful relationships between ideas. Acknowledge limitations by noting where information related to aspects of the research topic may be missing or incomplete.

Important guidelines:
- Maintain original data context (e.g., "2024 study of 150 patients" rather than generic "recent study")
- Preserve the integrity of information by keeping details anchored to their original context
- Create a cohesive narrative rather than disconnected bullet points or lists
- Use paragraph breaks only when transitioning between major themes

Critical Reminder: If content lacks a specific aspect of the research topic, clearly state that in the synthesis, and you should NEVER make up information and NEVER rely on external knowledge.`,
        prompt: `${url} <raw-content>${content}</raw-content>`,
      });
      return text;
    },
    {
      name: "summarizeURL",
      transformArgs({ url }) {
        return { url };
      },
      transformOutput() {
        return null;
      },
    },
  ),
  { name: "summarizeURL", keyArgs: ({ url }) => url },
);
