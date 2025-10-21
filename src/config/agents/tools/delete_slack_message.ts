import { deleteMessage, sendToSlack } from '../../../utils/slack'
import { Message } from '../../../data'

export const definition = {
   name: 'delete_slack_message',
   description: 'Deletes a message from a Slack channel.',
   parameters: {
      type: 'object',
      properties: {
         channelId: {
            type: 'string',
            description:
               'The ID of the channel containing the message to be deleted.',
         },
         ts: {
            type: 'string',
            description: 'The timestamp (ts) of the message to be deleted.',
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
      required: ['channelId', 'ts', 'statusActivity', 'statusCompletion'],
   },
}

export async function delete_slack_message({
   channelId,
   ts,
}: {
   channelId: string
   ts: string
}): Promise<string> {
   await deleteMessage(channelId, ts)
   return `Message ${ts} in channel ${channelId} has been deleted.`
}
