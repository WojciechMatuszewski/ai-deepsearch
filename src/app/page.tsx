import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { auth } from "~/server/auth/index.ts";
import { AuthButton } from "../components/auth-button.tsx";
import { ChatPage } from "./chat.tsx";
import { getChat, getChats } from "~/server/db/queries.ts";
import type { UIMessage } from "ai";
import { ChatList } from "~/components/chat-list.tsx";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ chatId?: string }>;
}) {
  const session = await auth();

  const userName = session?.user?.name ?? "Guest";
  const userId = session?.user.id;
  const isAuthenticated = userId != null;

  const { chatId: chatIdFromParams } = await searchParams;
  const chatId = chatIdFromParams ?? crypto.randomUUID();

  const [initialMessages, initialChats] = await Promise.all([
    getInitialMessages({ chatId, userId }),
    getInitialChats({ userId }),
  ]);

  return (
    <div className="flex h-screen bg-gray-950">
      {/* Sidebar */}
      <div className="flex w-64 flex-col border-r border-gray-700 bg-gray-900">
        <div className="p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-400">Your Chats</h2>
            {isAuthenticated ? (
              <Link
                href="/"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
                title="New Chat"
              >
                <PlusIcon className="h-5 w-5" />
              </Link>
            ) : null}
          </div>
        </div>
        <div className="-mt-1 flex-1 space-y-2 overflow-y-auto px-4 pt-1 scrollbar-thin scrollbar-track-gray-800 scrollbar-thumb-gray-600">
          <ChatList
            chats={initialChats.map((chat) => {
              return {
                id: chat.id,
                title: chat.title,
              };
            })}
            activeChatId={chatId}
            isAuthenticated={isAuthenticated}
          />
        </div>
        <div className="p-4">
          <AuthButton
            isAuthenticated={isAuthenticated}
            userImage={session?.user?.image}
          />
        </div>
      </div>

      <ChatPage
        initialMessages={initialMessages}
        chatId={chatId}
        userName={userName}
        isAuthenticated={isAuthenticated}
      />
    </div>
  );
}

async function getInitialChats({ userId }: { userId: string | undefined }) {
  if (!userId) {
    return [];
  }

  return await getChats({ userId });
}

async function getInitialMessages({
  chatId,
  userId,
}: {
  chatId: string | undefined;
  userId: string | undefined;
}): Promise<Array<UIMessage>> {
  if (!chatId) {
    return [];
  }

  if (!userId) {
    return [];
  }

  const chat = await getChat({ userId, chatId });
  if (!chat) {
    return [];
  }

  return chat.messages.map(({ id, parts, role, annotations }) => {
    return {
      id,
      parts: parts as UIMessage["parts"],
      role: role as UIMessage["role"],
      content: "",
      annotations: annotations as UIMessage["annotations"],
    };
  });
}
