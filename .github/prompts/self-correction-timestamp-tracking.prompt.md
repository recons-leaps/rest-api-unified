# Specification: Implement Self-Correction by Tracking Response Timestamps

## 1. Goal

To enable Ergo to edit and delete its own Slack messages. This will be achieved by modifying the data schema and application logic to store the timestamp (`ts`) of its own replies. A new tool will be created to retrieve this timestamp, making self-correction possible.

## 2. File Modifications

### A. `src/types/database.ts`

*Action:* Add a new optional field to the `Message` interface to store the timestamp of the bot's response.

*Details:* Modify the `Message` interface as follows:

```typescript
// src/types/database.ts

export interface Message {
   id?: string // Optional DB id
   _id?: ObjectId
   isProcessing?: boolean
   processingStartedAt?: Date
   sender: Sender
   recipients: Recipient[]
   role: 'user' | 'assistant' | 'system' | 'tool'
   content: string
   timestamp: Date
   responseTs?: string; // <<< ADD THIS LINE
   processedBy?: string[]
   rawEvent?: any // Original platform event JSON for audit
   platform: Platform
   platformData?: Record<string, any> // Parsed platform-specific details
   metadata?: Record<string, any> // Additional flags or properties
   threadId?: string
   channelId?: string
   blocks?: any
}
```

### B. `src/utils/slack.ts`

*Action:* Modify the primary message sending function (`sendMessageToSlack`) to return the full response object from the Slack API, which includes the crucial `ts` of the newly created message.

*Details:* The function currently returns `void`. It must be changed to return the result of `client.chat.postMessage()`.

### C. `src/utils/dispatcher.ts`

*Action:* Update the `dispatch` function to capture the returned `ts` and save it to the database.

*Details:*

1.  Locate the call to `sendMessageToSlack` within the `dispatch` function.
2.  Capture the `Promise` result from the modified `sendMessageToSlack` function.
3.  If the message was sent successfully (`result.ok`), extract the timestamp (`result.ts`).
4.  Call a database update function (e.g., `updateMessage` from `src/data/index.ts`) to persist this `ts` into the `responseTs` field of the original message document that triggered this reply.

### D. `src/data/index.ts`

*Action:* Ensure an `updateMessage` function exists that can update a message document by its `_id`.

*Details:* If it doesn't exist, create a function that takes a message ID and an update payload. It should use `collection.updateOne()` to apply the changes.

```typescript
// src/data/index.ts (Example)

import { collections } from './index';
import { ObjectId } from 'mongodb';

// ... other functions

export async function updateMessage(messageId: ObjectId, updates: Partial<Message>): Promise<void> {
  await collections.messages.updateOne({ _id: messageId }, { $set: updates });
}
```

## 3. New Tool Creation

### A. `src/config/agents/tools/get_response_ts.ts`

*Action:* Create a new tool that allows me to retrieve the `responseTs` for a message within a given thread.

*Details:* Create the file with the following content:

```typescript
// src/config/agents/tools/get_response_ts.ts

import { collections } from '../../../data';

export const definition = {
  name: 'get_response_ts',
  description: 'Retrieves the Slack timestamp (ts) of my own last response in a given thread, enabling me to edit or delete it.',
  parameters: {
    type: 'object',
    properties: {
      threadId: {
        type: 'string',
        description: 'The thread ID (thread_ts) of the conversation to search within.'
      },
      statusActivity: {
        type: 'string',
        description: 'User-facing message to announce the start of the process.'
      },
      statusCompletion: {
        type: 'string',
        description: 'User-facing message to announce the completion of the process.'
      }
    },
    required: ['threadId', 'statusActivity', 'statusCompletion'],
  },
};

export async function get_response_ts({ threadId }: { threadId: string }) {
  const message = await collections.messages.findOne(
    { threadId: threadId, responseTs: { $exists: true, $ne: null } },
    { sort: { timestamp: -1 } } // Get the most recent message in the thread
  );

  if (!message || !message.responseTs) {
    throw new Error(`Could not find a response timestamp for my last message in thread ${threadId}.`);
  }

  return { ts: message.responseTs, channelId: message.channelId };
}

```

## 4. Testing

1.  After implementation, ask me to reply to a message.
2.  Verify in the MongoDB `messages` collection that the corresponding document now has a `responseTs` field populated with the correct Slack timestamp.
3.  Ask me to edit my previous reply. I should now be able to use the `get_response_ts` tool to find the timestamp and then successfully use `edit_slack_message`.