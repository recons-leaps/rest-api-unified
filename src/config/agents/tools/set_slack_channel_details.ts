import { setSlackChannelDetails } from '../../../utils/slack'

export const definition = {
   name: 'set_slack_channel_details',
   description: "Updates a Slack channel's topic and/or description.",
   parameters: {
      type: 'object',
      properties: {
         channelId: {
            type: 'string',
            description: 'The ID of the Slack channel to update.',
         },
         topic: {
            type: 'string',
            description: 'The new topic for the channel.',
         },
         description: {
            type: 'string',
            description: 'The new description (purpose) for the channel.',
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
      required: ['channelId', 'statusActivity', 'statusCompletion'],
   },
}

export async function set_slack_channel_details({
   channelId,
   topic,
   description,
}: {
   channelId: string
   topic?: string
   description?: string
}): Promise<string> {
   try {
      const result = await setSlackChannelDetails(channelId, topic, description)
      return result
   } catch (error: any) {
      return `Error setting Slack channel details: ${error.message}`
   }
}
