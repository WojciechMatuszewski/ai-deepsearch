# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

- `pnpm dev` - Start development server with Turbo
- `pnpm build` - Build the application for production
- `pnpm check` - Run linting and type checking
- `pnpm lint` - Run ESLint
- `pnpm lint:fix` - Run ESLint with auto-fix
- `pnpm typecheck` - Run TypeScript type checking
- `pnpm format:write` - Format code with Prettier
- `pnpm format:check` - Check code formatting
- `pnpm evals` - Run evaluation tests with evalite

## Database Commands

- `pnpm db:push` - Push Drizzle schema to PostgreSQL database (run after schema changes)
- `pnpm db:generate` - Generate Drizzle migrations
- `pnpm db:migrate` - Run Drizzle migrations
- `pnpm db:studio` - Open Drizzle Studio for database management
- `pnpm db:reset` - Reset database using custom script

## Infrastructure Scripts

- `./start-database.sh` - Start PostgreSQL database
- `./start-redis.sh` - Start Redis server

## Code Architecture

This is a Next.js 15 AI-powered chat application with search grounding capabilities.

### Core Structure

**Frontend (App Router)**

- `src/app/page.tsx` - Main server-rendered landing page
- `src/app/chat.tsx` - Client-side chat interface using `useChat` hook
- `src/app/chat/[chatId]/page.tsx` - Individual chat pages
- `src/app/api/chat/route.ts` - Main chat API endpoint with streaming

**AI/LLM System**

- `src/server/llm/llm.ts` - Core LLM integration using Vercel AI SDK
- `src/server/llm/agent-loop.ts` - Multi-step search and scrape agent with SystemContext
- `src/server/llm/context.ts` - System context management for agent loops
- `src/server/llm/tools/` - Tool implementations (web search, scraping)

**Data Layer**

- `src/server/db/schema.ts` - Drizzle ORM schema (users, chats, messages, requests)
- `src/server/db/queries.ts` - Database query helpers
- `src/server/auth/` - NextAuth.js authentication setup

**External Services**

- `src/serper.ts` - Serper API integration for web search
- `src/server/redis/redis.ts` - Redis client with rate limiting logic
- `src/server/langfuse/langfuse.ts` - LangFuse observability integration

### Key Features

1. **Search Grounding**: Agent performs web searches and scrapes content to provide current information
2. **Rate Limiting**: Global and per-user rate limiting using Redis
3. **Authentication**: NextAuth.js with admin privileges
4. **Observability**: LangFuse tracing and OpenTelemetry instrumentation
5. **Evaluation**: evalite-based testing framework in `src/evals/`

### Agent Flow

The agent loop (`agent-loop.ts`) implements a search-scrape-answer pattern:

1. Searches web using Serper API
2. Scrapes relevant pages for detailed content
3. Synthesizes information into comprehensive answers
4. Limits to 10 steps maximum

### File Naming Conventions

- Use dash-case for component files: `auth-button.tsx`, `chat-message.tsx`
- TypeScript over JavaScript
- Import types with `import type { ... }`
- Use `lucide-react` for icons
- Use `size-*` instead of `h-* w-*` for consistent sizing
- Use `sonner` for toast notifications

### Environment Variables

Environment variables are validated in `src/env.js` using `@t3-oss/env-nextjs`. Changes to `.env` must be reflected there.

### Package Manager

Use `pnpm` for all package management operations.
