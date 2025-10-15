
import { saveMessage as originalSaveMessage } from '../../src/data'
import { setMockSaveMessage } from './__mocks__/data'

jest.mock('../../src/data', () => {
  const originalModule = jest.requireActual('../../src/data')
  return {
    ...originalModule,
    saveMessage: jest.fn(),
  }
})

export const mockSaveMessage = originalSaveMessage as jest.Mock

beforeEach(() => {
  mockSaveMessage.mockClear()
  setMockSaveMessage(mockSaveMessage)
})
