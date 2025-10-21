import { addReactionToMessage } from '../../../utils/slack'

export const definition = {
   name: 'add_slack_reaction',
   description: 'Adds a reaction to a specific message in a Slack channel.',
   parameters: {
      type: 'object',
      properties: {
         channelId: {
            type: 'string',
            description: 'The ID of the channel containing the message.',
         },
         timestamp: {
            type: 'string',
            description: 'The timestamp of the message to react to.',
         },
         reaction: {
            type: 'string',
            description:
               'The name of the emoji to use for the reaction (e.g., "eyes", "thumbsup").',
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

export async function add_slack_reaction({
   channelId,
   timestamp,
   reaction,
   statusActivity,
   statusCompletion,
}: {
   channelId: string
   timestamp: string
   reaction: string
   statusActivity: string
   statusCompletion: string
}): Promise<string> {
   try {
      await addReactionToMessage(channelId, timestamp, reaction)
      return `Successfully added reaction :${reaction}: to message.`
   } catch (error: any) {
      return `Error adding reaction: ${error.message}`
   }
}
