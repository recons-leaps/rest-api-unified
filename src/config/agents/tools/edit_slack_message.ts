import { updateMessage, sendToSlack } from '../../../utils/slack'
import { Message } from '../../../data'

export const definition = {
   name: 'edit_slack_message',
   description:
      'Edits a message that was previously posted in a Slack channel.',
   parameters: {
      type: 'object',
      properties: {
         channelId: {
            type: 'string',
            description:
               'The ID of the channel containing the message to be edited.',
         },
         ts: {
            type: 'string',
            description: 'The timestamp (ts) of the message to be edited.',
         },
         new_text: {
            type: 'string',
            description:
               'The new text to replace the original message content.',
         },
         statusActivity: {
            type: 'string',
            description:
               'A user-facing message to announce the start of the process.',
         },
         statusCompletion: {
            type: 'string',
            description:
               'A user-facing message to announce the completion of the process.',
         },
      },
      required: [
         'channelId',
         'ts',
         'new_text',
         'statusActivity',
         'statusCompletion',
      ],
   },
}

export async function edit_slack_message({
   channelId,
   ts,
   new_text,
}: {
   channelId: string
   ts: string
   new_text: string
}): Promise<string> {
   await updateMessage(channelId, ts, new_text)
   return `Message ${ts} in channel ${channelId} has been updated.`
}
