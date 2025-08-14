import { type Message } from "ai";

type QueryResultSearchResult = {
  title: string;
  url: string;
  snippet: string;
};

export type SearchResult = {
  query: string;
  content: string;
  url: string;
  snippet: string;

  date: string | undefined;
  title: string;
};

export class SystemContext {
  step = 0;

  searchHistory: Array<SearchResult> = [];

  lastFeedback: string | undefined = undefined;

  private executedQueries = new Set<string>();

  constructor(private messages: Array<Message>) {}

  shouldStop() {
    return this.step >= 10;
  }

  incrementStep() {
    this.step += 1;
  }

  reportSearches(searches: Array<SearchResult>) {
    this.searchHistory.push(...searches);
  }

  getMessageHistory(): string {
    return this.messages
      .map(({ role, content }) => {
        return `<${role}>${content}</${role}>`;
      })
      .join("\n\n");
  }

  getLastFeedback(): string {
    return `
      <feedback-from-evaluator
        ${this.lastFeedback}
      </feedback-from-evaluator>
    `;
  }

  getSearchHistory(): string {
    const formatSearchResult = ({
      content,
      query,
      title,
      url,
      snippet,
    }: SearchResult) => {
      return `## Search: ${query}
      ${toQueryResult({ snippet, title, url })}
      <content>
        ${content}
      </content>`;
    };

    return this.searchHistory.map(formatSearchResult).join("\n\n");
  }

  getSearchCount() {
    return this.searchHistory.length;
  }

  getNewQueries(queries: Array<string>): Array<string> {
    const newQueries: Array<string> = [];

    for (const query of queries) {
      if (this.executedQueries.has(query)) {
        continue;
      }

      this.executedQueries.add(query);
      newQueries.push(query);
    }

    return newQueries;
  }
}

const toQueryResult = (query: QueryResultSearchResult) => {
  return [`### ${query.title}`, query.url, query.snippet].join("\n\n");
};
