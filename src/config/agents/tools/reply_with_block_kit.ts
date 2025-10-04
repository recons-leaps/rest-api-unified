import { sendBlockKitMessage } from '../../../utils/slack'

// In: src/config/agents/tools/reply_with_block_kit.ts

export const definition = {
   name: 'reply_with_block_kit',
   description:
      'Sends a message to Slack using a Block Kit payload for rich, interactive UIs.',
   parameters: {
      type: 'object',
      properties: {
         blocks: {
            type: 'array',
            description: 'A valid JSON array of Block Kit blocks.',
         },
         fallbackText: {
            type: 'string',
            description:
               'Plain text summary for notifications and accessibility.',
         },
      },
      required: ['blocks', 'fallbackText'],
   },
}

export async function reply_with_block_kit(props: {
   blocks: any[]
   fallbackText: string
   channel: string
   thread_ts?: string
}) {
   await sendBlockKitMessage(
      props.channel,
      props.blocks,
      props.fallbackText,
      props.thread_ts
   )
}
