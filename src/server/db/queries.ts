import type { Message } from "ai";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "~/server/db";
import { chats, messages, requests } from "~/server/db/schema";
import { withTracing } from "~/server/hooks";

export const upsertChat = withTracing(
  async ({
    userId,
    chatId,
    messages: newMessages,
    title,
  }: {
    userId: string;
    chatId: string;
    messages: Array<Message>;
    title?: string;
  }) => {
    const existingChat = await db.query.chats.findFirst({
      where: eq(chats.id, chatId),
    });
    if (existingChat && existingChat.userId != userId) {
      throw new Error("Invalid chat for the user");
    }

    await db.transaction(async (tx) => {
      if (existingChat) {
        await tx.delete(messages).where(eq(messages.chatId, chatId));
        if (title != null) {
          await tx
            .update(chats)
            .set({ title })
            .where(eq(chats.id, existingChat.id));
        }
      } else {
        await tx.insert(chats).values({
          id: chatId,
          userId,
          createdAt: new Date(),
          title,
        });
      }

      await tx.insert(messages).values(
        newMessages.map((message, index) => {
          return {
            id: crypto.randomUUID(),
            chatId,
            parts: message.parts,
            role: message.role,
            annotations: message.annotations,
            order: index,
            content: message.content,
          };
        }),
      );
    });

    return { isExistingChat: existingChat != null };
  },
  { name: "upsertChat" },
);

export const getChat = withTracing(
  async ({ userId, chatId }: { userId: string; chatId: string }) => {
    const chat = await db.query.chats.findFirst({
      where: and(eq(chats.id, chatId), eq(chats.userId, userId)),
      with: {
        messages: {
          orderBy(fields, operators) {
            return operators.asc(fields.order);
          },
        },
      },
    });

    return chat;
  },
  {
    name: "getChat",
  },
);

export async function getChats({ userId }: { userId: string }) {
  const userChats = await db.query.chats.findMany({
    where: eq(chats.userId, userId),
    orderBy(fields, operators) {
      return operators.desc(fields.createdAt);
    },
    with: {
      messages: {
        where(fields, operators) {
          return operators.eq(fields.order, 0);
        },
      },
    },
  });

  return userChats;
}

export const incrementRequests = withTracing(
  async ({ userId, now }: { userId: string; now: Date }) => {
    const startOfDay = new Date(now);
    startOfDay.setUTCHours(0, 0, 0, 0);

    const data = await db
      .insert(requests)
      .values({ userId, amount: 1, timestamp: startOfDay })
      .onConflictDoUpdate({
        target: [requests.userId, requests.timestamp],
        set: {
          amount: sql`${requests.amount} + 1`,
        },
      })
      .returning({
        amount: requests.amount,
      });
    const [{ amount } = { amount: 1 }] = data;

    return amount;
  },
  {
    name: "incrementRequests",
  },
);

export const countRequests = withTracing(
  async ({ userId, now }: { userId: string; now: Date }) => {
    const startOfDay = new Date(now);
    startOfDay.setUTCHours(0, 0, 0, 0);

    const requestCount = await db.query.requests.findFirst({
      where: and(
        eq(requests.userId, userId),
        gte(requests.timestamp, startOfDay),
      ),
    });

    return requestCount?.amount ?? 0;
  },
  {
    name: "countRequests",
  },
);
