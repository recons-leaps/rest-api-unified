import { GoogleGenAI } from '@google/genai'

/*
 * GoogleGenAIClient
 *
 * Lightweight wrapper around Google's JavaScript GenAI client (Gemini) to
 * provide a consistent chat/text completion surface similar to AzureOpenAIClient.
 *
 * This file uses a dynamic import so the repository doesn't require the
 * Google package to be installed at import-time. After you install the
 * official package (see https://github.com/googleapis/js-genai) adapt the
 * concrete request shapes in `init()` and `chatCompletion()` to match the
 * exact SDK version you installed.
 */

export type ChatMessage = {
   role: 'system' | 'user' | 'assistant' | 'tool'
   content: string
}

export type CompletionResult = {
   text: string
   raw?: any
}

export class GoogleGenAIClient {
   private client: any | null = null
   private initialized = false
   private apiKey?: string
   private model?: string
   // cached tools registered via registerTools
   private registeredTools: any[] = []
   // stored tool call mode
   private toolCallMode?: any

   constructor(opts?: { apiKey?: string; model?: string }) {
      // Prefer explicit constructor option, then GOOGLE_API_KEY, then legacy API_KEY
      this.apiKey =
         opts?.apiKey ?? process.env.GOOGLE_API_KEY ?? process.env.API_KEY
      this.model = opts?.model ?? process.env.GOOGLE_MODEL ?? 'gemini-2.5-flash'
   }

   // Initialize the underlying Google GenAI client using the official
   // `@google/genai` package. This mirrors the Quickstart from the repo:
   // import { GoogleGenAI } from '@google/genai'
   // const ai = new GoogleGenAI({ apiKey })
   async init() {
      if (this.initialized) return
      if (!this.apiKey)
         throw new Error(
            'GoogleGenAIClient: API key is required (pass in constructor or set GOOGLE_API_KEY)'
         )

      // Instantiate the official client imported at top.
      try {
         this.client = new GoogleGenAI({ apiKey: this.apiKey })
      } catch (err) {
         throw new Error(
            `GoogleGenAIClient: failed to construct GoogleGenAI client: ${(err as Error)?.message ?? String(err)}`
         )
      }

      this.initialized = true
   }

   async registerTools(toolDefs: any[], mode?: any): Promise<void> {
      if (!Array.isArray(toolDefs)) return
      const newOnes = toolDefs.filter(
         (t) => !this.registeredTools.some((r) => r.name === t.name)
      )
      // Map incoming ToolDef to Google function shape if possible
      const mapped = newOnes.map((t) => {
         const fn: any = {
            name: t.name,
            description: t.description ?? '',
            parameters: t.parameters
               ? { type: 'object', properties: t.parameters }
               : { type: 'object', properties: {} },
         }
         return fn
      })
      this.registeredTools.push(...mapped)
      this.toolCallMode = mode // Store the mode
      try {
         if ((this as any).verbose) {
            console.info(
               '[google] Registered tools:',
               JSON.stringify(mapped, null, 2)
            )
            if (mode) {
               console.info('[google] Tool call mode:', mode)
            }
         }
      } catch (e) {
         /* ignore */
      }
   }

   // Chat-style completion: accepts messages array and returns first choice text
   async chatCompletion(
      messages: ChatMessage[],
      opts?: { maxTokens?: number; temperature?: number }
   ): Promise<CompletionResult> {
      await this.init()
      // The exact request shape depends on the installed Google GenAI SDK.
      // Provide a few adaptation attempts for common patterns.

      // Join messages into a single prompt as a fallback
      const prompt = messages.map((m) => `${m.role}: ${m.content}`).join('\n')

      // The official SDK exposes `ai.models.generateContent` which returns an
      // object with `.text` (string) and other metadata. We'll call that method
      // and return the first text result. If tools are registered, append a
      // serialized tools block so the model can reason about available tools.
      try {
         const ai = this.client?.ai ?? this.client
         if (
            !ai ||
            !ai.models ||
            typeof ai.models.generateContent !== 'function'
         ) {
            throw new Error(
               'GoogleGenAIClient: underlying client does not expose ai.models.generateContent — check @google/genai version'
            )
         }

         // Build request configuration
         let requestConfig: any = {
            model: this.model,
            contents: prompt, // Start with base prompt
            config: {
               temperature: opts?.temperature,
               maxOutputTokens: opts?.maxTokens,
            },
         }

         // If tools are registered, configure tool calling
         if (this.registeredTools && this.registeredTools.length > 0) {
            try {
               // Attempt native tool configuration
               const tools = this.registeredTools.map((tool: any) => ({
                  function_declarations: [tool],
               }))

               let toolConfig: any = {}
               if (this.toolCallMode) {
                  const mapToGoogleMode = (mode: any) => {
                     switch (mode) {
                        case 'auto':
                           return { mode: 'AUTO' }
                        case 'none':
                           return { mode: 'NONE' }
                        case 'required':
                           return { mode: 'ANY' }
                        case 'any':
                           return { mode: 'ANY' }
                        default:
                           if (typeof mode === 'object' && mode.functions) {
                              return {
                                 mode: 'SPECIFIED',
                                 allowed_function_names: mode.functions,
                              }
                           }
                           return { mode: 'AUTO' }
                     }
                  }
                  toolConfig = mapToGoogleMode(this.toolCallMode)
               } else {
                  toolConfig = { mode: 'AUTO' }
               }

               requestConfig.tools = tools
               requestConfig.tool_config = {
                  function_calling_config: toolConfig,
               }

               try {
                  if ((this as any).verbose) {
                     console.info(
                        '[google] Using native tool calling with config:',
                        {
                           tools: tools.length,
                           tool_config: toolConfig,
                        }
                     )
                  }
               } catch (e) {
                  /* ignore */
               }
            } catch (toolError) {
               // Fallback to prompt engineering if native tools fail
               console.warn(
                  '[google] Native tool calling failed, falling back to prompt engineering:',
                  toolError
               )
               const toolsBlock = this.registeredTools
                  .map((t: any) => `- ${t.name}: ${t.description || ''}`)
                  .join('\n')
               const finalPrompt = `${prompt}\n\nAvailable tools:\n${toolsBlock}`
               requestConfig.contents = finalPrompt

               try {
                  if ((this as any).verbose)
                     console.info(
                        '[google] Appended tools block to prompt (fallback):',
                        JSON.stringify(this.registeredTools, null, 2)
                     )
               } catch (e) {
                  /* ignore */
               }
            }
         }

         const res = await ai.models.generateContent(requestConfig)

         // The SDK sets `.text` on the response for convenience.
         const text =
            res?.text ??
            (Array.isArray(res?.candidates)
               ? res.candidates[0]?.content
               : undefined) ??
            ''
         return { text: String(text), raw: res }
      } catch (err) {
         // Re-throw with some context
         throw new Error(
            `GoogleGenAIClient: generateContent failed: ${(err as Error)?.message ?? String(err)}`
         )
      }
   }

   // Single-prompt text completion convenience wrapper
   async textCompletion(
      prompt: string,
      opts?: { maxTokens?: number; temperature?: number }
   ): Promise<CompletionResult> {
      return this.chatCompletion([{ role: 'user', content: prompt }], opts)
   }
}

export default GoogleGenAIClient
