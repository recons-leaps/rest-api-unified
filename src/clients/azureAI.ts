import {
   UnifiedAIClient,
   UnifiedCompletionResult,
   UnifiedClientError,
} from './UnifiedAIClient'

const client = new UnifiedAIClient({ provider: 'azure' })

export async function getCompletion(
   messages: Array<{ role: string; content: string }>
): Promise<UnifiedCompletionResult> {
   try {
      const result = await client.createCompletion({ messages })
      return result
   } catch (error: unknown) {
      if (error instanceof UnifiedClientError) {
         // Handle known API client errors
         console.error('Azure UnifiedAIClient error:', error.message)
         throw error
      }
      // Unexpected errors
      console.error('Unexpected error in Azure AI client:', error)
      throw error
   }
}
