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
   statusActivity,
   statusCompletion,
}: {
   channelId: string
   ts: string
   statusActivity: string
   statusCompletion: string
}): Promise<string> {
   const activityMessage: Message = {
      sender: { type: 'assistant' },
      recipients: [],
      role: 'assistant',
      content: statusActivity,
      platform: 'slack',
      platformData: { channel: channelId },
      threadId: ts,
      timestamp: new Date(),
   }
   await sendToSlack(activityMessage)

   await deleteMessage(channelId, ts)

   const completionMessage: Message = {
      sender: { type: 'assistant' },
      recipients: [],
      role: 'assistant',
      content: statusCompletion,
      platform: 'slack',
      platformData: { channel: channelId },
      threadId: ts,
      timestamp: new Date(),
   }
   await sendToSlack(completionMessage)

   return `Message ${ts} in channel ${channelId} has been deleted.`
}
