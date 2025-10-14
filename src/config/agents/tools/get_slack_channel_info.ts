import { getSlackChannelInfo } from '../../../utils/slack'

export const definition = {
   name: 'get_slack_channel_info',
   description:
      'Retrieves the name, topic, and description for a given Slack channel ID.',
   parameters: {
      type: 'object',
      properties: {
         channelId: {
            type: 'string',
            description:
               'The ID of the Slack channel to retrieve information for.',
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

export async function get_slack_channel_info({
   channelId,
}: {
   channelId: string
}): Promise<string> {
   try {
      const channelInfo = await getSlackChannelInfo(channelId)
      if (channelInfo) {
         return JSON.stringify(channelInfo, null, 2)
      }
      return `Could not retrieve information for channel ${channelId}.`
   } catch (error: any) {
      return `Error getting Slack channel info: ${error.message}`
   }
}
