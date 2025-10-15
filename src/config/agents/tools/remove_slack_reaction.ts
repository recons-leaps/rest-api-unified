import { removeReactionFromMessage } from '../../../utils/slack'

export const definition = {
   name: 'remove_slack_reaction',
   description:
      'Removes a previously added reaction from a specific message in a Slack channel.',
   parameters: {
      type: 'object',
      properties: {
         channelId: {
            type: 'string',
            description: 'The ID of the channel containing the message.',
         },
         timestamp: {
            type: 'string',
            description:
               'The timestamp of the message to remove the reaction from.',
         },
         reaction: {
            type: 'string',
            description:
               'The name of the emoji reaction to remove (e.g., "eyes", "thumbsup").',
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
         'timestamp',
         'reaction',
         'statusActivity',
         'statusCompletion',
      ],
   },
}

export async function remove_slack_reaction({
   channelId,
   timestamp,
   reaction,
}: {
   channelId: string
   timestamp: string
   reaction: string
}): Promise<string> {
   try {
      await removeReactionFromMessage(channelId, timestamp, reaction)
      return `Successfully removed reaction :${reaction}: from message.`
   } catch (error: any) {
      return `Error removing reaction: ${error.message}`
   }
}
