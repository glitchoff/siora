import { tool } from "ai";
import { z } from "zod";

export const greetingTool = tool({
  description: "Return a friendly greeting message.",
  inputSchema: z.object({
    name: z.string().optional().describe("Optional name to greet"),
  }),
  execute: async ({ name }) => {
    return { message: name ? `Hello, ${name}!` : "Hello! How can I help you today?" };
  },
});