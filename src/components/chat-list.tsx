"use client";

import { useChat } from "@ai-sdk/react";
import type { JSONValue } from "ai";
import Link from "next/link";

type ChatListChat = {
  id: string;
  title: string | null;
};

export function ChatList({
  chats,
  activeChatId,
  isAuthenticated,
}: {
  chats: Array<ChatListChat>;
  activeChatId: string | undefined;
  isAuthenticated: boolean;
}) {
  if (chats.length === 0) {
    return (
      <p className="text-sm text-gray-500">
        {isAuthenticated
          ? "No chats yet. Start a new conversation!"
          : "Sign in to start chatting"}
      </p>
    );
  }

  return (
    <ul className="flex flex-1 flex-col gap-2">
      {chats.map((chat) => {
        return (
          <ChatListChat
            chat={chat}
            isActive={chat.id === activeChatId}
            key={chat.id}
          />
        );
      })}
    </ul>
  );
}

function ChatListChat({
  chat,
  isActive,
}: {
  chat: ChatListChat;
  isActive: boolean;
}) {
  const { data } = useChat({ id: chat.id });
  const title = chatTitleFromData({ data, chatId: chat.id }) ?? chat.title;

  return (
    <li key={chat.id} className="w-full">
      <Link
        href={`/?chatId=${chat.id}`}
        className={`block flex-1 rounded-lg p-3 text-left text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-400 ${
          isActive ? "bg-gray-700" : "hover:bg-gray-750 bg-gray-800"
        }`}
      >
        {title ?? "Thinking!"}
      </Link>
    </li>
  );
}

function chatTitleFromData({
  data,
  chatId,
}: {
  data: Array<JSONValue> | undefined;
  chatId: string;
}) {
  console.log(data);
  if (!data) {
    return undefined;
  }

  for (const dataEntry of data) {
    if (typeof dataEntry !== "object") {
      continue;
    }

    if (!dataEntry) {
      continue;
    }

    if (Array.isArray(dataEntry)) {
      continue;
    }

    const isChatTitleUpdate = dataEntry.type === "CHAT_TITLE_UPDATE";
    if (!isChatTitleUpdate) {
      continue;
    }

    const isMatchingChatId = dataEntry.chatId === chatId;
    if (!isMatchingChatId) {
      continue;
    }

    console.log("received chat update on FE", dataEntry.title);
    return dataEntry.title as string;
  }

  return undefined;
}
