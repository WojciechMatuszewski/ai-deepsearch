type NextStepsAnnotation = {
  type: "PLANNING_NEXT_STEPS";
  data: {
    plan: string;
    queries: Array<string>;
  };
};

type NewActionAnnotation = {
  type: "NEW_ACTION";
  data: {
    type: "continue" | "answer";
    title: string;
    reasoning: string;
  };
};

type SearchWebAnnotation = {
  type: "SEARCHING_THE_WEB";
  data: {
    queries: Array<string>;
  };
};

type SearchWebSources = {
  type: "SEARCH_SOURCES";
  data: {
    urls: Array<string>;
  };
};

export type CustomMessageAnnotation =
  | NextStepsAnnotation
  | NewActionAnnotation
  | SearchWebAnnotation
  | SearchWebSources;
