"use client";

import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { Square } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useStickToBottom } from "use-stick-to-bottom";
import { ChatMessage } from "~/components/chat-message";
import { SignInModal } from "~/components/sign-in-modal";

interface ChatProps {
  userName: string;
  chatId: string | undefined;
  isAuthenticated: boolean;
  initialMessages: Array<UIMessage>;
}

export const ChatPage = ({
  userName,
  isAuthenticated,
  chatId,
  initialMessages,
}: ChatProps) => {
  const router = useRouter();

  const { messages, input, handleInputChange, handleSubmit, status, stop } =
    useChat({
      onResponse(response) {
        const chatIdHeaderValue = response.headers.get("x-chat-id");
        if (chatIdHeaderValue) {
          router.push(`?chatId=${chatIdHeaderValue}`);
        }
      },
      id: chatId,
      initialMessages,
      body: {
        chatId,
      },
    });
  const searchParams = useSearchParams();
  const chatIdFromSearchParams = searchParams.get("chatId");

  useEffect(() => {
    if (!chatIdFromSearchParams) {
      return;
    }

    return () => {
      stop();
    };
  }, [chatIdFromSearchParams, stop]);

  const [modalOpen, setModalOpen] = useState(false);
  const isLoading = status === "streaming";

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      return setModalOpen(true);
    }

    handleSubmit(e);
  };

  const handleStop = () => {
    stop();
  };

  return (
    <>
      <div className="flex flex-1 flex-col">
        <ChatMessages messages={messages} userName={userName} />
        <div className="border-t border-gray-700">
          <form
            onSubmit={handleFormSubmit}
            className="mx-auto max-w-[65ch] p-4"
          >
            <div className="flex gap-2">
              <input
                value={input}
                onChange={handleInputChange}
                placeholder="Say something..."
                autoFocus
                aria-label="Chat input"
                className="flex-1 rounded border border-gray-700 bg-gray-800 p-2 text-gray-200 placeholder-gray-400 focus:border-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={isLoading ? handleStop : handleFormSubmit}
                disabled={false}
                className="rounded bg-gray-700 px-4 py-2 text-white hover:bg-gray-600 focus:border-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-50 disabled:hover:bg-gray-700"
              >
                {isLoading ? <Square className="size-4" /> : "Send"}
              </button>
            </div>
          </form>
        </div>
      </div>

      <SignInModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
        }}
      />
    </>
  );
};

function ChatMessages({
  messages,
  userName,
}: {
  messages: Array<UIMessage>;
  userName: string;
}) {
  const { scrollRef, contentRef } = useStickToBottom();

  return (
    <div
      ref={scrollRef}
      className="flex-1 overflow-auto scrollbar-thin scrollbar-track-gray-800 scrollbar-thumb-gray-600 hover:scrollbar-thumb-gray-500"
    >
      <div
        ref={contentRef}
        role="log"
        aria-label="Chat messages"
        className="mx-auto w-full max-w-[65ch] flex-1 p-4"
      >
        {messages.map((message, index) => {
          return (
            <ChatMessage key={index} message={message} userName={userName} />
          );
        })}
      </div>
    </div>
  );
}
