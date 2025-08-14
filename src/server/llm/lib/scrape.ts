import FirecrawlApp from "@mendable/firecrawl-js";
import { env } from "~/env";
import { cacheWithRedis } from "~/server/redis/redis";

const firecrawl = new FirecrawlApp({ apiKey: env.FIRECRAWL_API_KEY });

export async function scrapeWebsites({ urls }: { urls: Array<string> }) {
  const pendingResults = urls.map((url) => {
    return scrapeWebsite({ url });
  });

  return await Promise.all(pendingResults);
}

const scrapeWebsite = cacheWithRedis(
  async ({ url }: { url: string }) => {
    try {
      const scrapeResponse = await firecrawl.scrapeUrl(url, {
        formats: ["markdown"],
        storeInCache: false,
        parsePDF: false,
      });

      if (!scrapeResponse.success) {
        return { success: false, content: "", url };
      }

      return {
        success: true,
        content: scrapeResponse.markdown ?? "",
        url,
      };
    } catch (error) {
      console.error(error);

      return {
        success: false,
        content: "",
        url,
      };
    }
  },
  {
    name: "scrapeWebsite",
  },
);
