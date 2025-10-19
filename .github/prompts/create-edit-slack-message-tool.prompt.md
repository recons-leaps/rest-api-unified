## Goal: Create the `edit_slack_message` Tool

Our objective is to create a new tool named `edit_slack_message` that allows the agent to modify the content of an existing Slack message. This is essential for implementing the 'status dashboard' pattern in our new operations channel.

### 1. Files to Create

- `src/config/agents/tools/edit_slack_message.ts`

### 2. Implementation Details

Please create the file `src/config/agents/tools/edit_slack_message.ts` with the following content. This file defines both the tool's schema and its execution logic, following the established pattern in our codebase.

```
import { SlackTool } from '../../../utils/slackUtils';
import { ToolDefinition } from '../../../utils/toolRegistry';

export const definition: ToolDefinition = {
  name: 'edit_slack_message',
  description: 'Edits an existing message in a Slack channel.',
  parameters: {
    type: 'object',
    properties: {
      channelId: {
        type: 'string',
        description: 'The ID of the channel containing the message to be edited.',
      },
      timestamp: {
        type: 'string',
        description: 'The unique timestamp (ts) of the message to be edited.',
      },
      text: {
        type: 'string',
        description: 'The new plain text content for the message. This is required and serves as fallback text for notifications.',
      },
      blocks: {
        type: 'array',
        description: 'An optional JSON array of Block Kit blocks to update the message with for rich formatting.',
        items: {
          type: 'object',
        },
      },
      statusActivity: {
        type: 'string',
        description: 'A user-facing message to announce the start of the editing process.',
      },
      statusCompletion: {
        type: 'string',
        description: 'A user-facing message to announce the completion of the editing process.',
      },
    },
    required: ['channelId', 'timestamp', 'text', 'statusActivity', 'statusCompletion'],
  },
};

export async function edit_slack_message(props: {
  channelId: string;
  timestamp: string;
  text: string;
  blocks?: any[];
}): Promise<string> {
  const { channelId, timestamp, text, blocks } = props;
  const slack = new SlackTool();

  const response = await slack.client.chat.update({
    channel: channelId,
    ts: timestamp,
    text: text,
    ...(blocks && { blocks: blocks }),
  });

  if (!response.ok) {
    throw new Error(`Failed to edit Slack message: ${response.error}`);
  }

  return `Successfully edited message with timestamp ${timestamp} in channel ${channelId}`;
}

```

### 3. Testing Instructions

Once the tool is implemented, you can test it by providing the following instructions:

1. Post a test message to the `#engineering` channel.
2. Note the message's timestamp (you can get this by right-clicking the message and copying the link).
3. Instruct me to use the `edit_slack_message` tool with the channel ID (`C09LW3YP6CQ`), the message timestamp, and some new text.