import { getSlackChannelMembers } from '../../../utils/slack'

export const definition = {
   name: 'get_slack_members',
   description: 'Retrieves a list of member IDs for a given Slack channel ID.',
   parameters: {
      type: 'object',
      properties: {
         channelId: {
            type: 'string',
            description:
               'The ID of the Slack channel to retrieve members from.',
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

export async function get_slack_members({
   channelId,
}: {
   channelId: string
}): Promise<string> {
   try {
      const members = await getSlackChannelMembers(channelId)
      if (members) {
         return JSON.stringify(members, null, 2)
      }
      return `Could not retrieve members for channel ${channelId}.`
   } catch (error: any) {
      return `Error getting Slack channel members: ${error.message}`
   }
}
