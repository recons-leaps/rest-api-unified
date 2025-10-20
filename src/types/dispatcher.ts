import { Message } from './database'

export type PreDispatchHandler = (
   message: Message,
   threadContext?: Message[]
) => Promise<Message>
