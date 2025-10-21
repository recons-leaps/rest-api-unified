# Context Refresh: Message Processing Pipeline Refactor

Greetings. You are taking over a session where we have just completed a deep and successful debugging and refactoring of a core component of the Ergo agent platform. The primary objective was to harden the message processing pipeline, particularly in response to Slack interactivity events. We have successfully identified and fixed several subtle but critical bugs.

Your main directive is to continue this work with the utmost **care and caution**. You are to **always await express authorization** from the user before implementing any changes, especially any that could be destructive (e.g., deleting files or database entries).

---

### **System Behavior Overview**

The system is designed to process Slack messages in a robust, asynchronous manner. Here is the intended flow:

1. **Message Ingestion**: All incoming Slack events (new messages, edited messages, interactive events) are received by the route handler at `src/routes/messages/slack.ts`.
2. **Consistent Threading**: This handler is responsible for correctly interpreting the event and saving a `Message` document to the MongoDB database. A critical requirement is that **every message** must be assigned a `threadId`.
   -  For top-level messages, the `threadId` is the message's own timestamp (`ts`).
   -  For replies or threaded events, the `threadId` is the `thread_ts` from the event payload.
3. **Scheduled Processing**: A cron job, managed by `src/utils/periodicChecker.ts`, runs every few seconds. Its job is to find the next available, unprocessed thread.
4. **Surgical Locking**: To prevent race conditions, the `getAndLockNextThreadForProcessing` function in `src/data/index.ts` finds the oldest unprocessed thread and places a lock on its parent message by setting `isProcessing: true` and returning the specific `_id` of the locked document.
5. **Thought Cycle**: The `periodicChecker` then retrieves the full context of the thread, sends it to the AI model for a response, and processes any tool calls.
6. **Surgical Unlocking**: Upon completion (or failure) of a processing step, the `finally` block in `periodicChecker` calls the `unlockThreadById` function, which uses the specific `_id` to find the exact document and atomically remove the lock. This is critical for ensuring the thread can be processed again for subsequent replies.
7. **Intelligent Edit Handling**: When a user edits a message, the `handleMessageChanged` function in `slack.ts` does not simply update the text. Instead, it constructs a detailed **instructional prompt** that informs the model of the change. The `findAndUpdateMessageByTs` function then updates the original message with this new content and, crucially, **resets its processing state** (`processedBy: []`) and **clears any locks**, re-queuing it for the next processing cycle.
8. **Agent Autonomy**: The agent has been equipped with new tools, `edit_slack_message` and `delete_slack_message`, which allow it to autonomously manage its own responses in a thread to adapt to user edits.

---

### **Key Files for This Context**

-  `src/routes/messages/slack.ts`: The entry point for all incoming Slack messages. Contains the logic for parsing events and saving/updating messages.
-  `src/data/index.ts`: The data access layer. Contains the critical database functions for locking (`getAndLockNextThreadForProcessing`), unlocking (`unlockThreadById`), and updating messages (`findAndUpdateMessageByTs`).
-  `src/utils/periodicChecker.ts`: The core of the agent's thought cycle. It orchestrates finding, locking, processing, and unlocking message threads.
-  `src/utils/slack.ts`: Contains helper functions for interacting with the Slack API, including the new `updateMessage` and `deleteMessage` functions.
-  `src/config/agents/tools/`: This directory contains all the agent's available tools, including the newly created `edit_slack_message.ts` and `delete_slack_message.ts`.

---

### **Test Plan & Current Status**

We have been executing a formal test plan to validate the system's behavior. All tests have been **successfully completed**, and all identified bugs have been **fixed**.

-  [x] **Test: Receive and process a top-level message**
-  [x] **Test: Receive and process a threaded reply**
-  [x] **Test: Receive and process an updated message**
-  [x] **Test: Receive and process a new user reply**

The system is now in a stable, correctly functioning state. Your immediate objective is to stand by for the user's next instruction, prepared to continue development or begin a new series of tests with a full understanding of the current architecture.
