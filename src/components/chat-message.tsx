import type { ToolInvocation, UIMessage } from "ai";
import {
  AlertCircle,
  ArrowRight,
  Brain,
  CheckCircle,
  ChevronDown,
  Globe,
  Search,
  Wrench,
} from "lucide-react";
import ReactMarkdown, { type Components } from "react-markdown";
import type { CustomMessageAnnotation } from "~/server/types";

const components: Components = {
  // Override default elements with custom styling
  p: ({ children }) => <p className="mb-4 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-4 list-disc pl-4">{children}</ul>,
  ol: ({ children }) => <ol className="mb-4 list-decimal pl-4">{children}</ol>,
  li: ({ children }) => <li className="mb-1">{children}</li>,
  code: ({ className, children, ...props }) => (
    <code className={`${className ?? ""}`} {...props}>
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="mb-4 overflow-x-auto rounded-lg bg-gray-700 p-4">
      {children}
    </pre>
  ),
  a: ({ children, ...props }) => (
    <a
      className="text-blue-400 underline"
      target="_blank"
      rel="noopener noreferrer"
      {...props}
    >
      {children}
    </a>
  ),
};

const Markdown = ({ children }: { children: string }) => {
  return <ReactMarkdown components={components}>{children}</ReactMarkdown>;
};

interface ChatMessageProps {
  message: UIMessage;
  userName: string;
}

export const ChatMessage = ({ message, userName }: ChatMessageProps) => {
  const isAI = message.role === "assistant";

  return (
    <div className="mb-6">
      <div
        className={`rounded-lg p-4 ${
          isAI ? "bg-gray-800 text-gray-300" : "bg-gray-900 text-gray-300"
        }`}
      >
        <p className="mb-2 text-sm font-semibold text-gray-400">
          {isAI ? "AI" : userName}
        </p>

        <ReasoningSteps
          annotations={
            message.annotations as CustomMessageAnnotation[] | undefined
          }
        />

        {message.parts.length === 0 ? (
          <div role="status" aria-live="polite" aria-label="Message loading">
            <div className="animate-pulse space-y-2">
              <div className="h-4 w-1/3 rounded bg-gray-700"></div>
              <div className="h-4 w-5/6 rounded bg-gray-700"></div>
              <div className="h-4 w-2/3 rounded bg-gray-700"></div>
            </div>
            <span className="sr-only">Message loading...</span>
          </div>
        ) : null}

        {message.parts.map((part, index) => {
          if (part.type === "text") {
            return (
              <div key={`text-${index}`} className="prose prose-invert">
                <Markdown>{part.text}</Markdown>
              </div>
            );
          }

          if (part.type === "tool-invocation") {
            return (
              <ToolInvocation
                key={`tool-${index}`}
                toolInvocation={part.toolInvocation}
              />
            );
          }
          return null;
        })}
      </div>
    </div>
  );
};

const ActionAnnotation = ({
  annotation,
}: {
  annotation: Extract<CustomMessageAnnotation, { type: "NEW_ACTION" }>;
}) => {
  const isAnswer = annotation.data.type === "answer";

  return (
    <details className="group rounded-lg bg-gray-700/50 p-3 transition-colors hover:bg-gray-700/70">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-300 hover:text-gray-200">
        <div className="flex items-center gap-2">
          {isAnswer ? (
            <CheckCircle className="size-4 text-green-400" />
          ) : (
            <ArrowRight className="size-4 text-blue-400" />
          )}
          <span className="text-xs uppercase text-gray-500">
            {annotation.data.type}
          </span>
        </div>
        <span className="flex-1">{annotation.data.title}</span>
        <ChevronDown className="size-4 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <section className="mt-3 space-y-2">
        <article className="rounded bg-gray-800/50 p-3">
          <h4 className="mb-1 text-xs font-medium text-gray-400">Reasoning:</h4>
          <p className="text-sm leading-relaxed text-gray-300">
            {annotation.data.reasoning}
          </p>
        </article>
      </section>
    </details>
  );
};

const ToolInvocation = ({
  toolInvocation,
}: {
  toolInvocation: ToolInvocation;
}) => {
  const getStatusIcon = () => {
    switch (toolInvocation.state) {
      case "partial-call":
        return <AlertCircle className="size-4 text-yellow-400" />;
      case "call":
        return <Wrench className="size-4 text-blue-400" />;
      case "result":
        return <CheckCircle className="size-4 text-green-400" />;
      default:
        return <Wrench className="size-4 text-gray-400" />;
    }
  };

  const getStatusText = () => {
    switch (toolInvocation.state) {
      case "partial-call":
        return "Preparing tool call...";
      case "call":
        return "Executing tool...";
      case "result":
        return "Tool completed";
      default:
        return "Tool invocation";
    }
  };

  return (
    <div className="mb-4 rounded-lg border border-gray-600 bg-gray-800 p-3">
      <div className="mb-2 flex items-center gap-2">
        {getStatusIcon()}
        <span className="text-sm font-medium text-gray-300">
          {toolInvocation.toolName}
        </span>
        <span className="text-xs text-gray-500">({getStatusText()})</span>
      </div>

      {toolInvocation.state === "call" ||
      toolInvocation.state === "partial-call" ||
      toolInvocation.state === "result" ? (
        <details className="text-xs">
          <summary className="cursor-pointer text-gray-400 hover:text-gray-300">
            Show details
          </summary>
          <div className="mt-2 space-y-2">
            {toolInvocation.state === "call" ||
            toolInvocation.state === "partial-call" ? (
              <div>
                <span className="text-gray-500">Arguments:</span>
                <pre className="mt-1 rounded bg-gray-700 p-2 text-gray-300">
                  {JSON.stringify(toolInvocation.args, null, 2)}
                </pre>
              </div>
            ) : null}

            {toolInvocation.state === "result" ? (
              <div>
                <span className="text-gray-500">Result:</span>
                <pre className="mt-1 rounded bg-gray-700 p-2 text-gray-300">
                  {JSON.stringify(toolInvocation.result, null, 2)}
                </pre>
              </div>
            ) : null}
          </div>
        </details>
      ) : null}
    </div>
  );
};

const PlanningAnnotation = ({
  annotation,
}: {
  annotation: Extract<CustomMessageAnnotation, { type: "PLANNING_NEXT_STEPS" }>;
}) => {
  return (
    <details className="group rounded-lg bg-gray-700/50 p-3 transition-colors hover:bg-gray-700/70">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-300 hover:text-gray-200">
        <div className="flex items-center gap-2">
          <Brain className="size-4 text-purple-400" />
          <span className="text-xs uppercase text-gray-500">Planning</span>
        </div>
        <span className="flex-1">Next Steps</span>
        <ChevronDown className="size-4 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <section className="mt-3 space-y-3">
        <article className="rounded bg-gray-800/50 p-3">
          <h4 className="mb-1 text-xs font-medium text-gray-400">Plan:</h4>
          <p className="text-sm leading-relaxed text-gray-300">
            {annotation.data.plan}
          </p>
        </article>
        {annotation.data.queries.length > 0 && (
          <article className="rounded bg-gray-800/50 p-3">
            <h4 className="mb-2 text-xs font-medium text-gray-400">
              Queries to Execute:
            </h4>
            <ul className="space-y-1">
              {annotation.data.queries.map((query, queryIndex) => {
                return (
                  <li
                    key={queryIndex}
                    className="flex items-start gap-2 text-sm text-gray-300"
                  >
                    <span aria-hidden="true" className="text-gray-500">
                      •
                    </span>
                    <span className="leading-relaxed">{query}</span>
                  </li>
                );
              })}
            </ul>
          </article>
        )}
      </section>
    </details>
  );
};

const SearchAnnotation = ({
  annotation,
}: {
  annotation: Extract<CustomMessageAnnotation, { type: "SEARCHING_THE_WEB" }>;
}) => {
  return (
    <details className="group rounded-lg bg-gray-700/50 p-3 transition-colors hover:bg-gray-700/70">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-300 hover:text-gray-200">
        <div className="flex items-center gap-2">
          <Search className="size-4 text-cyan-400" />
          <span className="text-xs uppercase text-gray-500">Web Search</span>
        </div>
        <span className="flex-1">Searching</span>
        <ChevronDown className="size-4 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <section className="mt-3 space-y-2">
        <article className="rounded bg-gray-800/50 p-3">
          <h4 className="mb-1 text-xs font-medium text-gray-400">
            {annotation.data.queries.length === 1 ? "Query:" : "Queries:"}
          </h4>
          {annotation.data.queries.length === 1 ? (
            <p className="text-sm leading-relaxed text-gray-300">
              {annotation.data.queries[0]}
            </p>
          ) : (
            <ul className="m-0 space-y-1 p-0">
              {annotation.data.queries.map((query, queryIndex) => {
                return (
                  <li
                    key={queryIndex}
                    className="flex items-start gap-2 text-sm text-gray-300"
                  >
                    <span aria-hidden="true" className="text-gray-500">
                      •
                    </span>
                    <span className="leading-relaxed">{query}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </section>
    </details>
  );
};

const SearchSourcesAnnotation = ({
  annotation,
}: {
  annotation: Extract<CustomMessageAnnotation, { type: "SEARCH_SOURCES" }>;
}) => {
  return (
    <details className="group rounded-lg bg-gray-700/50 p-3 transition-colors hover:bg-gray-700/70">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-300 hover:text-gray-200">
        <div className="flex items-center gap-2">
          <Globe className="size-4 text-orange-400" />
          <span className="text-xs uppercase text-gray-500">Sources</span>
        </div>
        <span className="flex-1">Found Sources</span>
        <ChevronDown className="size-4 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <section className="mt-3 space-y-2">
        <article className="rounded bg-gray-800/50 p-3">
          <h4 className="mb-2 text-xs font-medium text-gray-400">
            URLs to Search:
          </h4>
          <ul className="m-0 space-y-1 p-0">
            {annotation.data.urls.map((url, urlIndex) => {
              return (
                <li
                  key={urlIndex}
                  className="flex items-start gap-2 text-sm text-gray-300"
                >
                  <span aria-hidden="true" className="text-gray-500">
                    •
                  </span>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-all leading-relaxed text-blue-400 hover:text-blue-300 hover:underline"
                  >
                    {url}
                  </a>
                </li>
              );
            })}
          </ul>
        </article>
      </section>
    </details>
  );
};

const ReasoningSteps = ({
  annotations: providedAnnotations,
}: {
  annotations: Array<CustomMessageAnnotation> | undefined;
}) => {
  const annotations = providedAnnotations ?? [];
  if (annotations.length === 0) {
    return null;
  }

  return (
    <section className="mb-4 space-y-2">
      <header className="flex items-center gap-2 text-sm text-gray-400">
        <Brain className="size-4" />
        <h3 className="m-0 font-medium">Agent Reasoning</h3>
      </header>
      <div className="space-y-2">
        {annotations.map((annotation, index) => {
          switch (annotation.type) {
            case "NEW_ACTION":
              return <ActionAnnotation key={index} annotation={annotation} />;
            case "PLANNING_NEXT_STEPS":
              return <PlanningAnnotation key={index} annotation={annotation} />;
            case "SEARCHING_THE_WEB":
              return <SearchAnnotation key={index} annotation={annotation} />;
            case "SEARCH_SOURCES":
              return (
                <SearchSourcesAnnotation key={index} annotation={annotation} />
              );
            default:
              return null;
          }
        })}
      </div>
    </section>
  );
};
