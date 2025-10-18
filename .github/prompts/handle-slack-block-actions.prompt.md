# Specification: Handle Slack `block_actions` Payloads

## 1. Goal

Update the Slack message router (`src/routes/messages/slack.ts`) to properly handle interactive `block_actions` payloads. This will enable the bot to respond to button clicks from Block Kit messages, treating them as new user commands.

## 2. Files to Modify

- `src/routes/messages/slack.ts`

## 3. Detailed Implementation Steps

### `src/routes/messages/slack.ts`

The current implementation of the main POST handler only checks for `url_verification` and `event` payloads from Slack. We need to add a new condition to handle the `payload` object that is sent for interactive components like buttons.

1.  **Detect the Interactive Payload**: Add a new `if` block inside the `router.post('/', ...)` function to check for the existence of `req.body.payload`. This is how Slack sends interactivity data.

2.  **Parse and Process**: When a `payload` is received:
    a. Parse the JSON string from `req.body.payload` into an object.
    b. Verify that the `type` of the payload is `block_actions`.
    c. Extract the relevant information: the user's ID, the channel ID, the thread timestamp (if any), and crucially, the `value` of the action that was triggered. This `value` will contain the command text from the button.
    d. Construct a new `Message` object, mapping the payload data to our internal schema.
    e. Use the existing `saveMessage()` function to persist this new message to the database. This will allow the standard message processing loop to pick it up as a new command.
    f. Immediately send a `200 OK` response to Slack to acknowledge receipt of the action. This is critical to prevent Slack from showing an error to the user.

### Example Code Snippet

Add this new block within the main `router.post('/')` handler, just after the `proxyActivatorService` check.

```
// Handle Slack Interactivity Payloads (e.g., button clicks)
if (req.body.payload) {
   try {
      const payload = JSON.parse(req.body.payload)

      if (payload.type === 'block_actions' && payload.actions.length > 0) {
         const action = payload.actions[0]
         const user = payload.user
         const channel = payload.channel
         const threadTs = payload.container?.thread_ts

         const message: Message = {
            platform: 'slack',
            id: payload.actions[0].action_ts, // Use action timestamp for a unique ID
            threadId: threadTs,
            channelId: channel.id,
            sender: {
               slack: user.id,
               type: 'user',
            },
            recipients: [],
            role: 'user',
            content: action.value, // The command text is in the action's value
            timestamp: new Date(parseFloat(payload.actions[0].action_ts) * 1000),
            rawEvent: payload,
            platformData: {
               team_id: payload.team.id,
            },
            metadata: {},
         }

         logMessage(
            LogLevel.Info,
            'Saving new message from block_action to DB:',
            JSON.stringify(message, null, 2)
         )
         await saveMessage(message)
         logMessage(LogLevel.Info, 'Block action message saved to DB')

         // Acknowledge the action immediately
         return res.status(200).send()
      }
   } catch (error) {
      logMessage(LogLevel.Error, 'Error processing Slack interactive payload:', error)
      return res.status(500).json({ error: 'Failed to process interactive payload' })
   }
}
```

## 4. Testing

1.  After implementing the changes, restart the application.
2.  Send a message that triggers a Block Kit response with buttons from the bot.
3.  Click one of the buttons.
4.  Verify in the application logs that the `block_actions` payload was received and processed.
5.  Check the database to confirm that a new message document was created with its `content` field set to the `value` of the button that was clicked.