# Specification: `reply_with_block_kit` Tool

## Objective
Create a dedicated tool to enable Ergo to send rich, interactive `Block Kit` messages in Slack. This provides a robust and maintainable method for creating complex UIs, decoupling content generation from message sending.

## Implementation Details
1.  **Create a new tool file:** `src/config/agents/tools/reply_with_block_kit.ts`
2.  **Export Schema Definition:** The file will export a `definition` object containing the tool's name, description, and parameter schema.
3.  **Export Execution Function:** The file will also export a `reply_with_block_kit` async function to handle the tool's logic.
4.  **Update Slack Utility:** This function will call a new or updated utility in `src/utils` designed to post messages to Slack using the `blocks` parameter in the `chat.postMessage` API.

## Proposed Schema and Function Signature

```typescript
// In: src/config/agents/tools/reply_with_block_kit.ts

export const definition = {
  name: "reply_with_block_kit",
  description: "Sends a message to Slack using a Block Kit payload for rich, interactive UIs.",
  parameters: {
    type: "object",
    properties: {
      blocks: {
        type: "array",
        description: "A valid JSON array of Block Kit blocks.",
      },
      fallbackText: {
        type: "string",
        description: "Plain text summary for notifications and accessibility.",
      },
    },
    required: ["blocks", "fallbackText"],
  },
};

export async function reply_with_block_kit(props: {
  blocks: any[];
  fallbackText: string;
}) {
  // Logic to call the updated Slack utility with the blocks payload
  // ...
}
```
