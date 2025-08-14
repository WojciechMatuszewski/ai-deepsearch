import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";

export const baseModel = anthropic("claude-4-sonnet-20250514");
export const fastModel = google("gemini-2.5-flash");
