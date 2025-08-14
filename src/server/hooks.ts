import type { LangfuseTraceClient } from "langfuse";
import { stringify } from "superjson";
import { langfuse } from "~/server/langfuse/langfuse";

type RequestContext = {
  trace: LangfuseTraceClient;
};

type RouteHandler = (request: Request) => Promise<Response>;

type RequestContextHandler = (
  request: Request,
  context: RequestContext,
) => Promise<Response>;

const storage = new globalThis.AsyncLocalStorage<RequestContext>();

export function withRequestContextRouteHandler(
  handler: RequestContextHandler,
): RouteHandler {
  const trace = langfuse.trace({
    name: "request",
  });

  return async function (request: Request) {
    return storage.run({ trace }, () => {
      return handler(request, { trace: trace });
    });
  };
}

type WithTracingFn<TArgs extends Array<unknown>, TResult> = (
  ...args: TArgs
) => Promise<TResult>;

export function withTracing<TArgs extends Array<unknown>, TResult>(
  fn: WithTracingFn<TArgs, TResult>,
  {
    name,
    transformArgs = (...args) => args,
    transformOutput = (output) => output,
  }: {
    name: string;
    transformArgs?: (...args: TArgs) => unknown;
    transformOutput?: (output: TResult) => unknown;
  },
) {
  return function withTracingWrapped(...args: TArgs) {
    const existingStore = storage.getStore();
    if (!existingStore) {
      return fn(...args);
    }

    const { trace } = existingStore;
    const span = trace.span({
      input: stringify(transformArgs(...args)),
      startTime: new Date(),
      name,
    });

    return fn(...args)
      .then((result) => {
        span.update({
          output: stringify(transformOutput(result)),
        });
        return result;
      })
      .finally(() => {
        span.end();
      });
  };
}
