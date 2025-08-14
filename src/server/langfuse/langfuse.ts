import { Langfuse } from "langfuse";
import { env } from "~/env";

export const langfuse = new Langfuse({
  secretKey: env.LANGFUSE_SECRET_KEY,
  publicKey: env.LANGFUSE_PUBLIC_KEY,
  baseUrl: env.LANGFUSE_HOST,
  environment: env.NODE_ENV,
});
