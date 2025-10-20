## Specification: Unified Agent Enhancements

### 1. High-Level Goal

This specification outlines a series of integrated enhancements to my core logic. The primary objectives are to:
1.  **Overhaul my message processing cycle** to be thread-centric, allowing me to engage in any conversation, not just those I initiate.
2.  **Implement an atomic locking mechanism** at the thread level to ensure robust, concurrent processing.
3.  **Introduce a pre-dispatch handler system** to create a modular, extensible pipeline for processing my outbound messages, enabling features like smart replies and automated summarization.

---

### 2. Implementation Details

#### Part A: Overhaul Thread Processing & Locking

My current linear message processing in `src/utils/periodicChecker.ts` will be replaced with a thread-focused, two-step locking mechanism.

**1. `src/data/index.ts` - New Data Access Function**

-   Create a new asynchronous function: `getAndLockNextThreadForProcessing(): Promise<{ threadId: string; channelId: string } | null>`.
-   This function will execute a MongoDB aggregation pipeline to *find* the oldest thread with unprocessed messages that is not currently locked.
-   Upon finding a candidate thread, it will perform an atomic `findOneAndUpdate` on the *parent message* of that thread to set `isProcessing: true`.
-   It will then return the `threadId` and `channelId` of the locked thread.
-   The existing `getAndMarkNextUnprocessedAgentMessage` function should be deprecated and removed.

-   **Core Aggregation Pipeline for `getAndLockNextThreadForProcessing`:**
    ```
    [
      // Stage 1: Find all unprocessed user/tool messages for me
      {
        $match: {
          role: { $in: ['user', 'tool'] },
          'processedBy': { $ne: 'ergo' }
        }
      },
      // Stage 2: Sort them to find the oldest unprocessed message first
      {
        $sort: {
          'timestamp': 1
        }
      },
      // Stage 3: Group by thread to get one candidate message per thread
      {
        $group: {
          _id: '$threadId',
          channelId: { $first: '$channelId' },
          unprocessedMessageTs: { $first: '$timestamp' }
        }
      },
      // Stage 4: Look up the parent message for each of these threads
      {
        $lookup: {
          from: 'messages',
          let: { thread_id: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$rawEvent.event.ts', '$$thread_id'] },
                    { $eq: ['$threadId', '$$thread_id'] }
                  ]
                }
              }
            }
          ],
          as: 'parentMessage'
        }
      },
      // Stage 5: Deconstruct the parent message array
      {
        $unwind: '$parentMessage'
      },
      // Stage 6: Filter out threads where the parent is already locked
      {
        $match: {
          'parentMessage.isProcessing': { $ne: true }
        }
      },
      // Stage 7: Sort the threads themselves to get the oldest one
      {
        $sort: {
          'unprocessedMessageTs': 1
        }
      },
      // Stage 8: Limit to the single next thread to process
      {
        $limit: 1
      }
    ]
    ```

**2. `src/utils/periodicChecker.ts` - Updated Thought Cycle**

-   Modify the `processNextAgentMessage` function.
-   It should now call `getAndLockNextThreadForProcessing()` to get the next task.
-   If a thread is returned, fetch *all* messages for that `threadId` to create the full `threadContext`.
-   Use this `threadContext` to build the payload for the AI model.
-   When calling `dispatchMessage` with my response, pass the full `threadContext` to it.

---

#### Part B: Pre-dispatch Handler System

The `dispatchMessage` function will be updated to support a middleware-style pipeline.

**1. `src/types/dispatcher.ts` (or a new types file) - Define Handler Interface**

-   Create a new type definition:
    ```
    import { Message } from './database';

    export type PreDispatchHandler = (
      message: Message,
      threadContext?: Message[]
    ) => Promise<Message>;
    ```

**2. `src/utils/dispatcher.ts` - Implement Handler Logic**

-   Create a private, module-level array to act as the handler registry: `const preDispatchHandlers: PreDispatchHandler[] = [];`
-   Create an exported function `registerPreDispatchHandler(handler: PreDispatchHandler)` to add handlers to the registry.
-   Update the `dispatchMessage` function signature to accept the full thread context: `export const dispatchMessage = async ({ message, threadContext }: { message: Message, threadContext?: Message[] }) => { ... }`
-   Inside `dispatchMessage`, before any other logic, iterate through the `preDispatchHandlers`. For each handler, pass the current message object and the optional `threadContext`. The message object should be updated with the return value of each handler, creating a processing chain.
    ```
    let processedMessage = { ...message };
    for (const handler of preDispatchHandlers) {
      processedMessage = await handler(processedMessage, threadContext);
    }
    // ...continue with dispatch logic using processedMessage
    ```

### 3. Summary of Files to Modify

1.  **`src/data/index.ts`**: 
    -   Add `getAndLockNextThreadForProcessing`.
    -   Remove `getAndMarkNextUnprocessedAgentMessage`.
2.  **`src/utils/periodicChecker.ts`**: 
    -   Rewrite `processNextAgentMessage` to use the new thread-locking and context-gathering logic.
    -   Ensure it passes the `threadContext` to `dispatchMessage`.
3.  **`src/utils/dispatcher.ts`**: 
    -   Update `dispatchMessage` to accept `threadContext`.
    -   Implement the handler registry and processing pipeline.
    -   Add `registerPreDispatchHandler`.
4.  **`src/types/`**: 
    -   Create a new file or update an existing one with the `PreDispatchHandler` type definition.

### 4. Testing Plan

-   **Test Case 1**: In a channel, reply to a user's top-level message. Verify that I process the thread and respond correctly.
-   **Test Case 2**: Create two separate threads with unprocessed user messages. Verify that I respond to the thread with the oldest unprocessed message first.
-   **Test Case 3**: Implement a simple logging handler using `registerPreDispatchHandler`. Verify that it logs the message content and thread context before a message is sent.
-   **Test Case 4**: Implement a handler that modifies the message content (e.g., appends a footer). Verify the modified message is what gets posted to Slack.