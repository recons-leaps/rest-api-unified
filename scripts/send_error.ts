import { logMessage, LogLevel } from '../src/utils/logger'

function sendTestError() {
   console.log('Sending a test error message...')
   try {
      // Simulate an error
      throw new Error('This is a test error generated for debugging purposes.')
   } catch (error: any) {
      logMessage(LogLevel.Error, 'Caught a test exception:', error.stack)
   }
   console.log('Test error message sent.')
}

sendTestError()
