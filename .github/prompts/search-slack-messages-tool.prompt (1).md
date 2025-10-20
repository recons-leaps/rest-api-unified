# Specification: Create `search_slack_messages` Tool

## 1. Goal

To enhance my contextual awareness and recall, we will create a new tool named `search_slack_messages`. This tool will allow me to programmatically search through Slack message history in specified channels or across all channels, providing me with the ability to find past decisions, retrieve information, and answer questions with greater accuracy.

## 2. File to Create

-   Create a new file: `src/config/agents/tools/search_slack_messages.ts`

## 3. Implementation Details

This new file will export a `definition` object and a corresponding function `search_slack_messages`.

### `search_slack_messages.ts`

```typescript
import { SlackClient } from '../../../clients/slack';

export const definition = {
  name: 'search_slack_messages',
  description: 'Searches for messages in Slack channels based on a query. Returns a summary of relevant messages.',
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'The search query. Can include standard Slack search modifiers like `in:#channel` or `from:@user`.'
      },
      channelId: {
        type: 'string',
        description: 'Optional. The specific channel ID to search within. If omitted, searches all accessible channels.'
      }
    },
    required: ['query']
  }
};

export async function search_slack_messages({ query, channelId }: { query: string; channelId?: string }) {
  const slackClient = SlackClient.getInstance();

  // Construct the search query
  const searchQuery = channelId ? `${query} in:<#${channelId}>` : query;

  const response = await slackClient.searchMessages(searchQuery);

  // Process the response to create a concise summary
  if (!response.messages || response.messages.matches.length === 0) {
    return 'No relevant messages found.';
  }

  const summary = response.messages.matches.slice(0, 5).map(match => {
    return `• *From @${match.username} in #${match.channel.name}*: ${match.text.substring(0, 200)}... (Link: ${match.permalink})`;
  }).join('\n');

  return `Found ${response.messages.matches.length} matching messages. Here are the top 5:\n${summary}`;
}
```

### 4. Key Logic Points

-   **Slack Client:** The tool should leverage the existing singleton `SlackClient` instance (`src/clients/slack.ts`) to make the API call. We may need to add a `searchMessages` method to the client if it doesn't already exist.
-   **Summarization:** The tool should not return the raw API response. It must process the `matches` array, extracting key information (username, channel, text snippet, permalink) and formatting it into a clean, readable summary string as shown above. Limiting the output to the top 5 results is a sensible default.
-   **Error Handling:** Per our standard practice, do not wrap the core logic in a `try...catch` block. The function should throw an exception on API failure, which will be handled by the central error handler.

## 5. Testing

1.  After implementing the tool, add a test case that directly calls the `search_slack_messages` function.
2.  Engage me in Slack and ask a question that requires searching our history, such as: `"Ergo, what have we discussed about the unified agent enhancements?"`
3.  Verify that I correctly identify the intent, call the new tool, and provide a useful summary based on the search results.