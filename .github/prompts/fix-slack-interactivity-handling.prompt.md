# Specification: Fix Slack Interactivity Handling

## Goal

Modify the Slack message handler to ensure that interactive events (specifically `block_actions` from button clicks) are not just saved to the database, but are actively processed as new inputs, triggering a new thought cycle.

## Analysis

The current implementation in `src/routes/messages/slack.ts` correctly receives `block_actions` payloads and saves them as a `Message` object in the database. However, this action alone does not trigger the `periodicChecker` to process it as a new prompt. The fix is to explicitly invoke the message processing logic for these interactive events, just as we would for a new text message.

We will import the core `processPendingMessages` function from `src/utils/periodicChecker.ts` and call it directly after saving the message from the block action.

## Files to Modify

### 1. `src/routes/messages/slack.ts`

**Action:** Update the `block_actions` handler to trigger message processing.

```typescript
// src/routes/messages/slack.ts

// Add this import at the top of the file
import { processPendingMessages } from '../../utils/periodicChecker'

// ... inside the router.post('/', ...) function

// Handle Slack Interactivity Payloads (e.g., button clicks)
if (req.body.payload) {
   try {
      const payload = JSON.parse(req.body.payload)

      if (payload.type === 'block_actions' && payload.actions.length > 0) {
         // ... (existing code to create the 'message' object)

         logMessage(
            LogLevel.Info,
            'Saving new message from block_action to DB:',
            JSON.stringify(message, null, 2)
         )
         await saveMessage(message)
         logMessage(LogLevel.Info, 'Block action message saved to DB')

         // *** NEW CODE START ***
         // Directly trigger the processing logic for the new message
         logMessage(LogLevel.Info, 'Triggering immediate processing for block action.')
         await processPendingMessages() // This will pick up the message we just saved
         // *** NEW CODE END ***

         // Acknowledge the action immediately
         return res.status(200).send()
      }
   } catch (error) {
      // ... (existing error handling)
   }
}

// ... rest of the file
```

## Testing Instructions

1.  After applying the changes, restart the application.
2.  Trigger an action that presents a Block Kit button in Slack (e.g., a smart reply).
3.  Click the button.
4.  **Expected Outcome:** The application should process the `value` of the button as a new command, and I should respond in Slack as if the user had typed that command.
5.  Check the application logs to confirm that `Triggering immediate processing for block action.` is logged.