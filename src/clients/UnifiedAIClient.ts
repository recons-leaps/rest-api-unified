import {
   AzureOpenAIClient,
   AzureOpenAIClientOptions,
} from './AzureOpenAIClient'
import GoogleGenAIClient from './GoogleGenAIClient'
import { LogLevel, print } from '../utils/logger'
import { Message } from '../data'
import { loadTools, getToolDefinitions } from '../utils/toolRegistry'

export type UnifiedClientProvider = 'azure' | 'google' | 'auto'
export type UnifiedToolCallMode = 'auto' | 'required' | 'none'

export type UnifiedChatMessage = Message

export type UnifiedCompletionResult = {
   content?: string
   text?: string // backward-compat alias
   raw?: any
   tools?: Array<{ name: string; args?: any; raw?: any }>
}

export type UnifiedClientOptions = {
   provider?: UnifiedClientProvider
   azure?: Partial<AzureOpenAIClientOptions> & { apiKey?: string }
   google?: { apiKey?: string; model?: string }
   inject?: { azure?: AzureOpenAIClient; google?: GoogleGenAIClient }
   verbose?: boolean
   toolCallMode?: UnifiedToolCallMode
}

export type UnifiedClientErrorOptions = {
   message: string
   code?: string
   provider?: UnifiedClientProvider
   cause?: any
   verbose?: boolean
}

export class UnifiedClientError extends Error {
   code?: string
   provider?: UnifiedClientProvider
   raw?: any

   constructor(opts: UnifiedClientErrorOptions) {
      super(opts.message)
      this.name = 'UnifiedClientError'
      this.code = opts.code
      this.provider = opts.provider
      this.raw = opts.cause
      // preserve cause for environments that support Error.cause
      if (opts.cause) (this as any).cause = opts.cause
      // If verbose requested, print the error (always print with error level)
      if (opts.verbose) {
         // use print helper to ensure consistent prefixing
         try {
            print({
               level: LogLevel.Error,
               verbose: true,
               args: ['UnifiedClientError:', opts.message, opts.cause ?? ''],
            })
         } catch (e) {
            console.error(
               '[ error ] UnifiedClientError:',
               opts.message,
               opts.cause ?? ''
            )
         }
      }
   }

   // Make the error JSON-serializable so callers that do JSON.stringify(err)
   // receive useful debugging fields (message, code, provider, raw, stack).
   toJSON() {
      return {
         name: this.name,
         message: this.message,
         code: this.code,
         provider: this.provider,
         raw: this.raw,
         stack: this.stack,
      }
   }
}

export class UnifiedAIClient {
   private opts: UnifiedClientOptions
   private provider: UnifiedClientProvider
   private azureClient?: AzureOpenAIClient
   private googleClient?: GoogleGenAIClient
   private injected?: { azure?: AzureOpenAIClient; google?: GoogleGenAIClient }
   private verbose?: boolean
   // cache of registered tools (basic record)
   private registeredTools: any[] = []
   // stored tool call mode
   private toolCallMode?: UnifiedToolCallMode

   constructor(opts: UnifiedClientOptions = {}) {
      this.opts = opts
      this.injected = opts.inject
      this.provider = this.resolveProvider(opts.provider)
      this.verbose = Boolean(opts.verbose)
      this.toolCallMode = opts.toolCallMode
   }

   async init(): Promise<void> {
      await this.initializeTools()
   }

   private async initializeTools(): Promise<void> {
      // Load tools but do not register them automatically
      await loadTools()
   }

   private resolveProvider(
      explicit?: UnifiedClientProvider
   ): UnifiedClientProvider {
      if (explicit && explicit !== 'auto') return explicit
      // First, detect provider based on provider-specific environment variables
      const hasAzure = Boolean(
         process.env.AZURE_API_URL || process.env.AZURE_API_KEY
      )
      const hasGoogle = Boolean(
         process.env.GOOGLE_API_KEY || process.env.API_KEY
      )
      if (hasAzure && !hasGoogle) return 'azure'
      if (hasGoogle && !hasAzure) return 'google'
      if (hasAzure && hasGoogle) return 'google'

      // Fallback to explicit override env vars (legacy AI_PROVIDER or AIML_PROVIDER)
      const envProv =
         (process.env.AI_PROVIDER as UnifiedClientProvider | undefined) ??
         (process.env.AIML_PROVIDER as UnifiedClientProvider | undefined) ??
         undefined
      if (envProv && envProv !== 'auto') return envProv

      return 'auto'
   }

   private async initAzure(): Promise<AzureOpenAIClient> {
      if (this.injected?.azure) return this.injected.azure
      if (this.azureClient) return this.azureClient

      const azureOpts: AzureOpenAIClientOptions = (this.opts.azure ?? {}) as any
      this.azureClient = new AzureOpenAIClient(
         azureOpts as AzureOpenAIClientOptions
      )
      // forward verbose setting to provider client for provider-side logging
      try {
         ;(this.azureClient as any).verbose = this.verbose
      } catch (e) {
         /* ignore */
      }
      return this.azureClient
   }

   private async initGoogle(): Promise<GoogleGenAIClient> {
      if (this.injected?.google) return this.injected.google
      if (this.googleClient) return this.googleClient

      const googleOpts = this.opts.google ?? {}
      this.googleClient = new GoogleGenAIClient({
         apiKey: googleOpts.apiKey,
         model: googleOpts.model ?? process.env.GOOGLE_MODEL,
      })
      try {
         ;(this.googleClient as any).verbose = this.verbose
      } catch (e) {
         /* ignore */
      }
      return this.googleClient
   }

   async chatCompletion(
      messages: UnifiedChatMessage[],
      opts?: { maxTokens?: number; temperature?: number }
   ): Promise<UnifiedCompletionResult> {
      const provider =
         this.provider === 'auto'
            ? this.detectProviderAtRuntime()
            : this.provider

      if (provider === 'google') {
         const g = await this.initGoogle()
         const gmsgs = messages.map((m) => ({
            role: m.role,
            content: m.content,
         }))
         const res = await (g as any).chatCompletion(gmsgs, {
            maxTokens: opts?.maxTokens,
            temperature: opts?.temperature,
         })
         // Attempt to extract tool calls from raw response (provider-specific)
         const tools: Array<{ name: string; args?: any; raw?: any }> = []
         try {
            const raw = res.raw ?? res
            const choices = raw?.choices ?? []
            for (const c of choices) {
               const fn = c?.message?.function_call ?? c?.function_call
               if (fn && fn.name) {
                  let args = undefined
                  try {
                     if (typeof fn.arguments === 'string')
                        args = JSON.parse(fn.arguments)
                     else args = fn.arguments
                  } catch (e) {
                     args = fn.arguments
                  }
                  tools.push({ name: fn.name, args, raw: fn })
               }
            }
         } catch (e) {
            /* ignore */
         }
         return { content: res.text, text: res.text, raw: res.raw, tools }
      }

      if (provider === 'azure') {
         const a = await this.initAzure()
         const res = await a.createCompletion({
            messages: messages.map((m) => ({
               role: m.role as any,
               content: m.content,
            })),
            maxTokens: opts?.maxTokens,
            temperature: opts?.temperature,
         } as any)
         // Extract tool calls from Azure response
         const tools: Array<{ name: string; args?: any; raw?: any }> = []
         try {
            const text = (res as any)?.text ?? ''
            const raw = res as any
            const choices = (raw?.choices as any) ?? []
            for (const c of choices) {
               const fn = c?.message?.function_call ?? c?.function_call
               if (fn && fn.name) {
                  let args = undefined
                  try {
                     if (typeof fn.arguments === 'string')
                        args = JSON.parse(fn.arguments)
                     else args = fn.arguments
                  } catch (e) {
                     args = fn.arguments
                  }
                  tools.push({ name: fn.name, args, raw: fn })
               }
            }
            return { content: text, text, raw: res, tools }
         } catch (e) {
            /* ignore */
         }
         return {
            content: (res as any)?.text ?? '',
            text: (res as any)?.text ?? '',
            raw: res,
         }
      }

      throw new UnifiedClientError({
         message:
            'UnifiedAIClient: unable to determine provider (set provider in options or AI_PROVIDER env var)',
         code: 'UNABLE_TO_DETERMINE_PROVIDER',
         provider,
      })
   }

   /**
    * Register a set of tool definitions so the underlying provider client can
    * expose them to the model (for function-calling / tool invocation).
    * ToolDef shape is intentionally loose here; provider clients will validate.
    */
   async registerTools(toolDefs: any[], mode?: any): Promise<void> {
      // This method is now a no-op, as tools are passed with each request.
      return
   }

   async textCompletion(
      prompt: string,
      opts?: { maxTokens?: number; temperature?: number }
   ): Promise<UnifiedCompletionResult> {
      const provider =
         this.provider === 'auto'
            ? this.detectProviderAtRuntime()
            : this.provider

      if (provider === 'google') {
         const g = await this.initGoogle()
         const res = await g.textCompletion(prompt, {
            maxTokens: opts?.maxTokens,
            temperature: opts?.temperature,
         })
         return { content: res.text, text: res.text, raw: res.raw }
      }

      if (provider === 'azure') {
         const a = await this.initAzure()
         const res = await a.createCompletion({
            prompt,
            maxTokens: opts?.maxTokens,
            temperature: opts?.temperature,
         } as any)
         return { content: res.text, text: res.text, raw: res.raw }
      }

      throw new UnifiedClientError({
         message:
            'UnifiedAIClient: unable to determine provider (set provider in options or AI_PROVIDER env var)',
         code: 'UNABLE_TO_DETERMINE_PROVIDER',
         provider,
      })
   }

   async createCompletion(
      req: any & { toolCallMode?: UnifiedToolCallMode }
   ): Promise<UnifiedCompletionResult> {
      const provider =
         this.provider === 'auto'
            ? this.detectProviderAtRuntime()
            : this.provider
      const mode = req.toolCallMode ?? this.toolCallMode

      if (provider === 'azure') {
         const a = await this.initAzure()
         // Pass the tools with the request
         const azureOptions: any = {
            ...req,
            tools: getToolDefinitions(),
         }
         if (mode && mode !== 'auto') {
            azureOptions.tool_choice = mode
         }
         const res = await a.createCompletion(azureOptions)
         const tools: Array<{ name: string; args?: any; raw?: any }> = []
         try {
            const raw = res?.raw ?? res
            const choices = raw?.choices ?? []
            for (const c of choices) {
               const fn = c?.message?.function_call ?? c?.function_call
               if (fn && fn.name) {
                  let args = undefined
                  try {
                     if (typeof fn.arguments === 'string')
                        args = JSON.parse(fn.arguments)
                     else args = fn.arguments
                  } catch (e) {
                     args = fn.arguments
                  }
                  tools.push({ name: fn.name, args, raw: fn })
               }
            }
         } catch (e) {
            /* ignore */
         }
         return { content: res.text, text: res.text, raw: res.raw, tools }
      }

      if (provider === 'google') {
         const g = await this.initGoogle()
         if (req.messages && req.messages.length > 0) {
            const gmsgs = req.messages.map((m: any) => ({
               role: m.role,
               content: m.content,
            }))

            let toolConfig: any
            if (mode) {
               toolConfig = {
                  functionCallingConfig: {
                     mode: mode === 'required' ? 'ANY' : mode.toUpperCase(),
                  },
               }
            }

            const gres = await (g as any).chatCompletion(gmsgs, {
               maxTokens: req.maxTokens,
               temperature: req.temperature,
               tools: getToolDefinitions(),
               toolConfig,
               model: req.model, // Add this line to pass the model from the request
            })
            const tools: Array<{ name: string; args?: any; raw?: any }> = []
            try {
               const raw = gres?.raw ?? gres
               const choices = raw?.choices ?? []
               for (const c of choices) {
                  const fn = c?.message?.function_call ?? c?.function_call
                  if (fn && fn.name) {
                     let args = undefined
                     try {
                        if (typeof fn.arguments === 'string')
                           args = JSON.parse(fn.arguments)
                        else args = fn.arguments
                     } catch (e) {
                        args = fn.arguments
                     }
                     tools.push({ name: fn.name, args, raw: fn })
                  }
               }
            } catch (e) {
               /* ignore */
            }

            // Fallback for <execute_tool> tags
            if (gres.text) {
               const toolRegex = /<execute_tool>([\s\S]*?)<\/execute_tool>/g
               let match
               const newContentParts = []
               let lastIndex = 0

               while ((match = toolRegex.exec(gres.text)) !== null) {
                  newContentParts.push(
                     gres.text.substring(lastIndex, match.index)
                  )
                  lastIndex = toolRegex.lastIndex

                  try {
                     let jsonString = match[1].trim()
                     jsonString = jsonString
                        .replace(/^```(json)?\s*/, '')
                        .replace(/\s*```$/, '')
                        .trim()

                     const toolData = JSON.parse(jsonString)

                     if (toolData.tool_name) {
                        const toolName = toolData.tool_name
                        delete toolData.tool_name
                        tools.push({
                           name: toolName,
                           args: toolData,
                           raw: match[0],
                        })
                     }
                  } catch (e) {
                     newContentParts.push(match[0])
                  }
               }
               newContentParts.push(gres.text.substring(lastIndex))
               const newText = newContentParts.join('').trim()

               // Only update if changes were made
               if (tools.length > 0 && newText !== gres.text) {
                  gres.text = newText
                  if (gres.content) {
                     gres.content = newText
                  }
               }
            }

            return { content: gres.text, text: gres.text, raw: gres.raw, tools }
         } else {
            const prompt = String(req.prompt ?? '')
            const gres = await g.textCompletion(prompt, {
               maxTokens: req.maxTokens,
               temperature: req.temperature,
            })
            return { content: gres.text, text: gres.text, raw: gres.raw }
         }
      }

      throw new UnifiedClientError({
         message:
            'UnifiedAIClient: unable to determine provider (set provider in options or AI_PROVIDER env var)',
         code: 'UNABLE_TO_DETERMINE_PROVIDER',
         provider,
      })
   }

   private detectProviderAtRuntime(): UnifiedClientProvider {
      const hasAzure = Boolean(
         process.env.AZURE_API_URL || process.env.AZURE_API_KEY
      )
      const hasGoogle = Boolean(
         process.env.GOOGLE_API_KEY || process.env.API_KEY
      )
      if (hasAzure && !hasGoogle) return 'azure'
      if (hasGoogle && !hasAzure) return 'google'
      if (hasAzure && hasGoogle) return 'google'
      throw new UnifiedClientError({
         message:
            'UnifiedAIClient: provider=auto but no provider-specific env vars found. Set options.provider or AI_PROVIDER.',
         code: 'NO_PROVIDER_DETECTED',
         provider: 'auto',
      })
   }
}

export default UnifiedAIClient
