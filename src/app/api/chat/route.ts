import type { JSONValue, Message } from "ai";
import {
  appendResponseMessages,
  createDataStreamResponse,
  generateObject,
} from "ai";
import z from "zod";
import { fastModel } from "~/model";
import { auth } from "~/server/auth";
import {
  countRequests,
  incrementRequests,
  upsertChat,
} from "~/server/db/queries";
import { withRequestContextRouteHandler } from "~/server/hooks";
import { langfuse } from "~/server/langfuse/langfuse";
import { streamFromDeepSearch } from "~/server/llm/llm";
import {
  checkRateLimit,
  recordRateLimit,
  type RateLimitConfig,
} from "~/server/redis/redis";

export const maxDuration = 60;

const config: RateLimitConfig = {
  maxRequests: 1,
  maxRetries: 3,
  windowMs: 20_000,
  keyPrefix: "global",
};

export const POST = withRequestContextRouteHandler(
  async (request: Request, { trace }) => {
    const rateLimitCheck = await checkRateLimit(config);
    if (!rateLimitCheck.allowed) {
      if (!(await rateLimitCheck.retry())) {
        return new Response("Rate limit exceeded", { status: 429 });
      }
    }

    await recordRateLimit(config);

    const session = await auth();
    if (!session) {
      return new Response("Unauthorized", { status: 401 });
    }
    const userId = session.user.id;
    const isAdmin = session.user.isAdmin;
    trace.update({ userId, metadata: { isAdmin } });

    if (!(await hasRequestsLeft({ isAdmin, userId }))) {
      return new Response("Too many requests", { status: 429 });
    }
    await incrementRequests({ userId, now: new Date() });

    const { messages, chatId } = (await request.json()) as {
      messages: Array<Message>;
      chatId: string;
    };

    const { isExistingChat } = await upsertChat({
      userId,
      chatId,
      messages,
    });
    trace.update({ sessionId: chatId });

    const currentDate = new Date().toISOString();
    const annotations: Array<JSONValue> = [];

    let pendingTitle = Promise.resolve<string | undefined>(undefined);
    if (!isExistingChat) {
      pendingTitle = generateChatTitle({ messages });
    }

    const response = createDataStreamResponse({
      execute: async (dataStream) => {
        pendingTitle = pendingTitle.then((title) => {
          if (title != null) {
            dataStream.writeData({
              type: "CHAT_TITLE_UPDATE",
              title,
              chatId,
            });
          }

          return title;
        });

        const result = await streamFromDeepSearch({
          writeMessageAnnotation: (...props) => {
            annotations.push(...props);
            return dataStream.writeMessageAnnotation(...props);
          },

          telemetry: {
            isEnabled: true,
            functionId: "agent",
            metadata: {
              langfuseTraceId: trace.id,
            },
          },
          onFinish: async ({ response }) => {
            const allMessages = appendResponseMessages({
              messages,
              responseMessages: response.messages,
            });
            const lastMessage = allMessages.at(-1);
            if (!lastMessage) {
              throw new Error(
                "Last message not found - this should never happen",
              );
            }
            lastMessage.annotations = annotations;
            const augmentedMessages = allMessages.with(-1, lastMessage);

            const chatTitle = await pendingTitle;

            await upsertChat({
              userId,
              chatId,
              messages: augmentedMessages,
              title: chatTitle,
            });

            await langfuse.flushAsync();
          },
          messages,
          currentDate,
        });

        result.mergeIntoDataStream(dataStream);
      },
      onError: (e) => {
        console.error(e);
        return "Oops, an error occurred!";
      },
    });

    if (!isExistingChat) {
      response.headers.set("x-chat-id", chatId);
    }
    return response;
  },
);

const MAX_REQUESTS_PER_DAY = 1;

async function hasRequestsLeft({
  userId,
  isAdmin,
}: {
  userId: string;
  isAdmin: boolean;
}) {
  if (isAdmin) {
    return true;
  }

  const madeRequests = await countRequests({ userId, now: new Date() });
  return madeRequests < MAX_REQUESTS_PER_DAY;
}

async function generateChatTitle({ messages }: { messages: Array<Message> }) {
  const {
    object: { title },
  } = await generateObject({
    model: fastModel,
    system: `You are a helpful assistant that generates concise, descriptive titles for chat conversations.
Generate a title that captures the main topic or intent of the user's first message.
The title should be:
- Short (2-6 words)
- Descriptive and specific
- Written in title case
- Not include words like "Chat about" or "Question about"`,
    messages: messages,
    schema: z.object({
      title: z.string(),
    }),
  });

  return title;
}
