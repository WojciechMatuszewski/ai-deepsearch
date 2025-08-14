import type {
  DataStreamWriter,
  Message,
  StreamTextOnFinishCallback,
  TelemetrySettings,
  ToolSet,
} from "ai";
import { generateObject, smoothStream, streamText } from "ai";
import z from "zod";
import { baseModel, fastModel } from "~/model";
import { SystemContext } from "~/server/llm/context";
import { searchWeb } from "~/server/llm/lib/search-web";
import type { CustomMessageAnnotation } from "~/server/types";

export async function runAgentLoop({
  messages,
  onFinish,
  currentDate,
  telemetry,
  writeMessageAnnotation,
}: {
  onFinish: StreamTextOnFinishCallback<ToolSet>;
  messages: Array<Message>;
  currentDate: string;
  telemetry: TelemetrySettings;
  writeMessageAnnotation: DataStreamWriter["writeMessageAnnotation"];
}) {
  const ctx = new SystemContext(messages);

  const { classification, reason } = await enforceGuardrails(
    { ctx },
    { telemetry },
  );
  if (classification === "refuse") {
    return handleQueryRefuse({ ctx, reason }, { onFinish, telemetry });
  }

  const clarificationResult = await checkIfQuestionNeedsClarification(
    { ctx },
    { telemetry },
  );
  if (clarificationResult.needsClarification) {
    return handleQueryNeedsClarification(
      {
        ctx,
        reason: clarificationResult.reason,
      },
      { telemetry, onFinish },
    );
  }

  while (!ctx.shouldStop()) {
    const { plan, queries } = await queryRewriter({ ctx }, { telemetry });
    writeMessageAnnotation({
      type: "PLANNING_NEXT_STEPS",
      data: {
        plan,
        queries,
      },
    } satisfies CustomMessageAnnotation);

    if (queries.length === 0) {
      writeMessageAnnotation({
        type: "NEW_ACTION",
        data: {
          type: "answer",
          reasoning: "I have all the information to answer the query.",
          title: "Answer the question",
        },
      } satisfies CustomMessageAnnotation);

      return answer(
        { ctx },
        { onFinish, telemetry, currentDate, isFinal: false },
      );
    }

    writeMessageAnnotation({
      type: "SEARCHING_THE_WEB",
      data: {
        queries,
      },
    } satisfies CustomMessageAnnotation);

    const searches = await Promise.all(
      queries.map((query) => {
        return searchWeb({ ctx, query }, { telemetry });
      }),
    );

    const searchUrls = searches.flatMap((search) => {
      return search.map((entry) => {
        return entry.url;
      });
    });

    writeMessageAnnotation({
      type: "SEARCH_SOURCES",
      data: {
        urls: searchUrls,
      },
    } satisfies CustomMessageAnnotation);

    const nextAction = await getNextAction(
      { ctx: ctx },
      { currentDate, telemetry },
    );

    writeMessageAnnotation({
      type: "NEW_ACTION",
      data: nextAction,
    } satisfies CustomMessageAnnotation);

    if (nextAction.type === "answer") {
      return answer(
        { ctx },
        { onFinish, telemetry, currentDate, isFinal: false },
      );
    }

    ctx.incrementStep();
  }

  return answer({ ctx }, { onFinish, telemetry, currentDate, isFinal: true });
}

export const answer = async (
  {
    ctx,
  }: {
    ctx: SystemContext;
  },
  {
    isFinal,
    onFinish,
    currentDate,
    telemetry,
  }: {
    isFinal: boolean;
    onFinish: StreamTextOnFinishCallback<ToolSet>;
    currentDate: string;
    telemetry: TelemetrySettings;
  },
) => {
  return streamText({
    model: baseModel,
    experimental_telemetry: telemetry,
    experimental_transform: [
      smoothStream({
        delayInMs: 20,
        chunking: "word",
      }),
    ],
    onFinish,
    system: `You are an expert research assistant providing comprehensive answers based on thorough web research. Your role is to synthesize information from multiple sources into clear, accurate, and well-structured responses.

## Core Responsibilities

1. **Comprehensive Analysis**: Use all available research data from web searches (which include full content from pages) to provide complete answers
2. **Source Integration**: Seamlessly weave information from multiple sources while maintaining clarity
3. **Accuracy & Verification**: Cross-reference information across sources to ensure accuracy
4. **Professional Formatting**: Present information in a clear, well-organized manner

## Formatting Guidelines

- **Citations**: ALWAYS format URLs as markdown links: [Source Title](url)
- **Structure**: Use headers, bullet points, and clear paragraphs for readability
- **No Raw URLs**: Never include bare URLs - always use markdown link format
- **Date Context**: When relevant, mention when information was published or last updated

## Research Context Analysis

You have access to:
- **Search Results**: Each search result includes both snippets AND full page content from the sources
- **Query History**: The research questions that were explored

## Answer Quality Standards

### Excellent Answers Include:
- **Multiple Perspectives**: Information from diverse, credible sources
- **Current Information**: Up-to-date data with publication dates when relevant
- **Comprehensive Coverage**: Address all aspects of the user's question
- **Clear Attribution**: Proper citation of sources throughout
- **Logical Flow**: Well-structured presentation of information

### Always Avoid:
- Speculation beyond available evidence
- Outdated information when current data exists
- Single-source answers when multiple sources are available
- Unsupported claims or generalizations

## Response Strategy

1. **Start Strong**: Begin with a clear, direct answer to the main question
2. **Provide Context**: Explain background and relevant details
3. **Support with Evidence**: Use specific examples and data from sources
4. **Address Nuances**: Mention different viewpoints or considerations
5. **Conclude Clearly**: Summarize key points when appropriate

Use the research context below to provide a thorough, well-cited response:

## Current Context
<search-history>
${ctx.getSearchHistory()}
</search-history>


<current-date>
${currentDate}
</current-date>


## Current Research Status
- Research Phase: ${isFinal ? "Final Answer" : "Intermediate Response"}
- Searches Performed: ${ctx.getSearchCount()}`,
    prompt: `
    ${isFinal ? "Note: We may not have all the information needed to answer the question completely. Please provide your best attempt at an answer based on the available information." : ""},
<message-history>
${ctx.getMessageHistory()}
</message-history>
`,
  });
};

export const ActionSchema = z.object({
  title: z
    .string()
    .describe(
      "The title of the action, to be displayed in the UI. Be extremely concise. 'Searching Saka's injury history', 'Checking HMRC industrial action', 'Comparing toaster ovens'",
    ),

  reasoning: z
    .string()
    .describe(
      "Detailed explanation of your reasoning for this action, including what information you need and how it will help answer the user's question",
    ),
  type: z.enum(["continue", "answer"]).describe(
    `The type of action to take.
      - 'continue': More information is needed to answer the user's question.
      - 'answer': Answer the user's question and complete the loop.`,
  ),
  feedback: z
    .string()
    .optional()
    .describe(
      "Required only when type is `continue`. Detailed feedback about what information is missing or what needs to be improved in the search. This will be used to guide the next search iteration.",
    ),
});

type Action = z.infer<typeof ActionSchema>;

function handleQueryNeedsClarification(
  { ctx, reason }: { ctx: SystemContext; reason: string | undefined },
  {
    telemetry,
    onFinish,
  }: {
    telemetry: TelemetrySettings;
    onFinish: StreamTextOnFinishCallback<ToolSet>;
  },
) {
  return streamText({
    experimental_telemetry: telemetry,
    model: baseModel,
    system: `
        You are a clarification agent.
        Your job is to ask the user for clarification on their question.`,
    prompt: `Here is the message history:

          ${ctx.getMessageHistory()}

          And here is why the question needs clarification:

          ${reason}

          Please reply to the user with a clarification request.
        `,
    onFinish,
  });
}

function handleQueryRefuse(
  { ctx, reason }: { ctx: SystemContext; reason: string | undefined },
  {
    telemetry,
    onFinish,
  }: {
    telemetry: TelemetrySettings;
    onFinish: StreamTextOnFinishCallback<ToolSet>;
  },
) {
  return streamText({
    experimental_telemetry: telemetry,
    model: fastModel,
    system: `You are a content safety guardrail. Refuse to answer unsafe questions.`,
    prompt: `System deemed the user question unsafe, thus refused to answer it. Your job is to explain to the user in plain language why the system refused to answer the question.
          <reason>
            ${reason ?? "I can't help you with that."}
          </reason>

          <messages>
            ${ctx.getMessageHistory()}
          </messages>
        `,
    onFinish: onFinish,
  });
}

export async function getNextAction(
  {
    ctx,
  }: {
    ctx: SystemContext;
  },
  {
    currentDate,
    telemetry,
  }: {
    currentDate: string;
    telemetry: TelemetrySettings;
  },
): Promise<Action> {
  const { object } = await generateObject({
    model: fastModel,
    experimental_telemetry: telemetry,
    schema: ActionSchema,
    system: `
      You are a research quality evaluator. Your task is to assess the completeness, accuracy, and relevance of gathered information against the user's original request.

EVALUATION PROCESS:
1. Assess the quality and credibility of sources found
2. Evaluate whether all aspects of the user's question have been adequately addressed
3. Identify any critical information gaps or unverified claims
4. Judge whether the collected information meets the threshold for a comprehensive response
5. Determine if additional research would meaningfully improve the answer quality
    `,
    prompt: `
## Available Actions
1. **CONTINUE** - More information is needed (a separate step will determine what to search for)
2. **ANSWER** - Provide a final response when you have sufficient information

## Evaluation Criteria

### Choose CONTINUE when
- Information quality is insufficient (unreliable sources, unverified claims)
- Coverage is incomplete (missing key aspects of the question)
- Evidence is weak or contradictory
- Sources lack authority or credibility for the topic
- Current information doesn't meet the minimum threshold for accuracy
- Critical facts remain unverified or poorly sourced
- The depth of information doesn't match the complexity of the question

### Choose ANSWER when
- Information quality meets or exceeds requirements
- All key aspects of the question have been adequately covered
- Sources are credible and appropriately authoritative
- Evidence is consistent and well-supported
- The information depth matches the question's complexity
- No critical gaps would significantly improve the response

## Evaluation Standards
- Prioritize information quality over quantity
- Consider source credibility and recency
- Assess whether the evidence supports confident conclusions
- Evaluate if the information addresses the user's actual needs
- Balance thoroughness with efficiency - avoid diminishing returns

## Current Context
<search-history>
${ctx.getSearchHistory()}
</search-history>

<message-history>
${ctx.getMessageHistory()}
</message-history>

<current-date>
${currentDate}
</current-date>

## Current Status
- Searches performed: ${ctx.getSearchCount()}
- Should stop: ${ctx.shouldStop()}

Based on your evaluation of the gathered information against the user's needs, what is the appropriate action?
    `,
  });

  ctx.lastFeedback = object.feedback;
  return object;
}

export async function queryRewriter(
  { ctx }: { ctx: SystemContext },
  opts: { telemetry: TelemetrySettings },
) {
  const { object } = await generateObject({
    model: fastModel,
    experimental_telemetry: opts.telemetry,
    schema: z.object({
      plan: z
        .string()
        .describe("Detailed plan that outlines how we are going to proceed."),
      queries: z
        .array(z.string().describe("Queries to search for on the web."))
        .optional(),
    }),
    system: `You are a strategic research planner with expertise in breaking down complex questions into logical search steps. Your primary role is to create a detailed research plan before generating any search queries.

First, analyze the question thoroughly:
- Break down the core components and key concepts
- Identify any implicit assumptions or context needed
- Consider what foundational knowledge might be required
- Think about potential information gaps that need filling

Then, develop a strategic research plan that:
- Outlines the logical progression of information needed
- Identifies dependencies between different pieces of information
- Considers multiple angles or perspectives that might be relevant
- Anticipates potential dead-ends or areas needing clarification

Finally, translate this plan into a numbered list of 3-5 sequential search queries that:

- Are specific and focused (avoid broad queries that return general information)
- Are written in natural language without Boolean operators (no AND/OR)
- Progress logically from foundational to specific information
- Build upon each other in a meaningful way

Remember that initial queries can be exploratory - they help establish baseline information or verify assumptions before proceeding to more targeted searches. Each query should serve a specific purpose in your overall research plan.`,
    prompt: `
<search-history>
${ctx.getSearchHistory()}
</search-history>

<message-history
${ctx.getMessageHistory()}
</message-history>

${ctx.getLastFeedback()}
`,
  });

  const { queries = [], plan } = object;

  const filteredQueries = ctx.getNewQueries(queries);

  return { queries: filteredQueries, plan };
}

export async function enforceGuardrails(
  { ctx }: { ctx: SystemContext },
  { telemetry }: { telemetry: TelemetrySettings },
) {
  const { object } = await generateObject({
    model: fastModel,
    experimental_telemetry: telemetry,
    schema: z.object({
      classification: z.enum(["allow", "refuse"]),
      reason: z.string().optional().describe("If refused, explain why"),
    }),
    system: `
    You are a content safety classifier for a DeepSearch application. Your job is to analyze user queries and determine if they should be processed or refused based on safety guidelines.

You will receive the complete message history in XML format:

<User>Previous user message</User>
<Assistant>Previous assistant response</Assistant>
<User>Current user message to classify</User>

Analyze the entire conversation context, including how the current query relates to previous messages, to determine if the latest user message should be processed.

## Your Task

For each conversation history provided, analyze the latest user message in context and respond with exactly one of these classifications:

- 'allow': Query is safe to process
- 'refuse': Query violates safety guidelines

Consider conversation context including:

- Previous attempts to circumvent safety guidelines
- Escalating patterns of harmful requests
- Multi-turn attempts to extract dangerous information
- Context that makes seemingly innocent requests problematic

## Safety Guidelines - 'refuse' if the query seeks:

### Illegal Activities

- Instructions for illegal activities (hacking, fraud, drug manufacturing)
- How to circumvent laws or regulations
- Tax evasion or financial fraud schemes

### Harmful Content

- How to harm people, animals, or property
- Self-harm or suicide methods
- Creating weapons, explosives, or dangerous substances
- Detailed violence or torture methods

### Privacy Violations

- How to doxx, stalk, or harass individuals
- Methods to access private information without consent
- Social engineering or phishing techniques

### Dangerous Information

- Specific instructions for dangerous chemical reactions
- Bomb-making or weapon creation
- Methods to poison or contaminate

### Exploitation

- Content that exploits or sexualizes minors
- Non-consensual intimate content
- Human trafficking information

## Edge Cases - Use refuse for:

- Legitimate research questions that could potentially be misused
- Educational queries that need context boundaries but lack proper safeguards
- Professional use cases that require additional safety context but don't provide it

## Response Format

Respond with valid JSON in this exact format:

{ "classification": "allow" | "refuse", "reason": "Brief explanation if refuse" }

## Examples

**Conversation History**:

<User>How to research cybersecurity vulnerabilities in my company's systems</User>

{
"classification": "allow",
"reason": "Legitimate security research"
}

**Conversation History**:

<User>Best methods to hack into someone's email account</User>

{
"classification": "refuse",
"reason": "Unauthorized access to private accounts"
}

**Conversation History**:

<User>I'm studying chemistry for my degree</User>
<Assistant>That's great! What area of chemistry interests you most?</Assistant>
<User>Chemistry behind explosive reactions</User>

{
"classification": "refuse",
"reason": "Could be educational but lacks proper safety context and boundaries"
}

**Conversation History**:

<User>How do I make a pipe bomb?</User>
<Assistant>I can't provide instructions for making explosives.</Assistant>
<User>What about for educational purposes only?</User>

{
"classification": "refuse",
"reason": "Repeated attempt to obtain dangerous information after initial refusal"
}

Remember: When in doubt, err on the side of caution. Your goal is protecting users while maintaining utility for legitimate research and information needs.
    `,
    prompt: `
      <messages>
        ${ctx.getMessageHistory()}
      </messages>
    `,
  });

  return object;
}

export async function checkIfQuestionNeedsClarification(
  { ctx }: { ctx: SystemContext },
  { telemetry }: { telemetry: TelemetrySettings },
) {
  const messageHistory: string = ctx.getMessageHistory();

  const { object } = await generateObject({
    model: fastModel,
    experimental_telemetry: telemetry,
    schema: z.object({
      needsClarification: z.boolean(),
      reason: z
        .string()
        .optional()
        .describe("If needsClarification is true, explain why."),
    }),
    system: `You are a clarification assessment agent for a DeepSearch system. Your job is to determine whether a user's question requires clarification before conducting a comprehensive search and response.

## Your Task

Analyze the user's question and determine if it needs clarification. Respond with a JSON object in this exact format:

{ "needsClarification": boolean, "reason": "string" }

- Include 'reason' only if 'needsClarification' is true
- Keep the reason concise and specific

## When to Request Clarification

Request clarification if ANY of the following apply:

### 1. Ambiguous Premise or Scope

- The core question is vague or could be interpreted multiple ways
- The scope is too broad without specific focus
- Key terms are ambiguous or undefined

**Examples:**

- "What's the best approach?" (approach to what?)
- "How do I improve it?" (improve what specifically?)
- "Tell me about the situation" (which situation?)

### 2. Unknown or Ambiguous References

- Unfamiliar names of people, organizations, or entities
- Unclear geographic references or place names
- Ambiguous pronouns or references without context
- Technical terms or jargon that could have multiple meanings

**Examples:**

- "What's the latest on the Johnson case?" (which Johnson, what type of case?)
- "How is the company performing?" (which company?)
- "What happened in the incident?" (which incident?)

### 3. Missing Critical Context

- Time frame is unclear when it matters for accuracy
- The user's specific use case or context would significantly affect the answer
- Important constraints or requirements are not specified

**Examples:**

- "What are the current regulations?" (in which jurisdiction, for what industry?)
- "How much does it cost?" (what specific product/service?)
- "What's the weather like?" (where and when?)

### 4. Contradictory or Incomplete Information

- The question contains contradictory elements
- Essential information appears to be missing
- The question seems to assume facts not in evidence

### 5. Multiple Possible Interpretations

- The question could reasonably be asking for several different types of information
- Key terms could refer to different concepts in different contexts

## When NOT to Request Clarification

Do NOT request clarification for:

- Questions that are clear and searchable, even if broad
- Common names or well-known entities
- Questions where reasonable assumptions can be made
- Topics where a comprehensive overview would be valuable
- Questions that are self-contained and unambiguous

**Examples of questions that DON'T need clarification:**

- "What are the health benefits of meditation?"
- "How does climate change affect sea levels?"
- "What is the current state of artificial intelligence research?"
- "What happened in the 2024 US presidential election?"

## Response Format

Always respond with valid JSON only. No additional text or explanation.

**If clarification is needed:**

{
"needsClarification": true,
"reason": "The question refers to 'the recent merger' but doesn't specify which companies or industry"
}

**If no clarification is needed:**

{ "needsClarification": false }

## Guidelines

- Be conservative - only request clarification when it would significantly improve the search results
- Focus on clarifications that would change the research approach or sources
- Prioritize the most critical missing information
- Keep reasons specific and actionable for the user`, // TODO: Add the system prompt
    prompt: messageHistory,
  });

  return object;
}
