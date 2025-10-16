import { Message } from '../../src/types/database'

let mockSaveMessage: (message: Message) => Promise<void> = async () => {}

export const setMockSaveMessage = (
   mock: (message: Message) => Promise<void>
) => {
   mockSaveMessage = mock
}

export const saveMessage = async (message: Message) => {
   return mockSaveMessage(message)
}
