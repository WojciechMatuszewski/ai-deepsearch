import {
  type DataStreamWriter,
  type Message,
  type StreamTextOnFinishCallback,
  type TelemetrySettings,
  type ToolSet,
} from "ai";
import { runAgentLoop } from "~/server/llm/agent-loop";

export function streamFromDeepSearch({
  onFinish,
  messages,
  currentDate,
  telemetry,
  writeMessageAnnotation = () => null,
}: {
  onFinish: StreamTextOnFinishCallback<ToolSet>;
  messages: Array<Message>;
  currentDate: string;
  telemetry: TelemetrySettings;
  writeMessageAnnotation?: DataStreamWriter["writeMessageAnnotation"];
}) {
  return runAgentLoop({
    messages,
    onFinish,
    telemetry,
    currentDate,
    writeMessageAnnotation,
  });
}

export async function askDeepSearch({
  messages,
  currentDate,
}: {
  messages: Array<Message>;
  currentDate: string;
}) {
  const result = await streamFromDeepSearch({
    messages,
    currentDate,
    onFinish: () => {
      return;
    },
    telemetry: {},
  });

  await result.consumeStream();

  return await result.text;
}
