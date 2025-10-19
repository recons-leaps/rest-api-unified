import { searchMessages } from '../../../utils/slack'

export const definition = {
   name: 'search_slack_messages',
   description:
      'Searches for messages in Slack channels based on a query. Returns a summary of relevant messages.',
   parameters: {
      type: 'object',
      properties: {
         query: {
            type: 'string',
            description:
               'The search query. Can include standard Slack search modifiers like `in:#channel` or `from:@user`.',
         },
         channelId: {
            type: 'string',
            description:
               'Optional. The specific channel ID to search within. If omitted, searches all accessible channels.',
         },
         statusActivity: {
            type: 'string',
            description:
               'User-facing message to announce what action is being performed.',
         },
         statusCompletion: {
            type: 'string',
            description: 'User-facing message to announce what the result was.',
         },
      },
      required: ['query', 'statusActivity', 'statusCompletion'],
   },
}

export async function search_slack_messages({
   query,
   channelId,
}: {
   query: string
   channelId?: string
}) {
   // Construct the search query
   const searchQuery = channelId ? `${query} in:<#${channelId}>` : query

   const response = await searchMessages(searchQuery)

   // Process the response to create a concise summary
   if (
      !response.messages ||
      !response.messages.matches ||
      response.messages.matches.length === 0
   ) {
      return 'No relevant messages found.'
   }

   const summary = response.messages.matches
      .slice(0, 5)
      .map((match: any) => {
         return `• *From @${match.username} in #${
            match.channel.name
         }*: ${match.text.substring(0, 200)}... (Link: ${match.permalink})`
      })
      .join('\n')

   return `Found ${response.messages.matches.length} matching messages. Here are the top 5:\n${summary}`
}
