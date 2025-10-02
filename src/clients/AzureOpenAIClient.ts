import {
   DefaultAzureCredential,
   getBearerTokenProvider,
   type TokenCredential,
} from '@azure/identity'
import { AzureOpenAI } from 'openai'
// augment types for Azure-specific models (optional, improves typing)
import '@azure/openai/types'

/**
 * Minimal wrapper around Azure OpenAI SDK to create completions.
 *
 * Usage:
 *   const client = new AzureOpenAIClient({ endpoint, deployment, credential });
 *   const res = await client.createCompletion({ prompt: 'Hello' });
 */
export interface AzureOpenAIClientOptions {
   endpoint: string // full Azure endpoint, e.g. https://my-resource.openai.azure.com
   deployment: string // deployment name for completions/chat
   apiVersion?: string // optional API version (defaults via env or SDK default)
   credential?: TokenCredential // TokenCredential compatible; defaults to DefaultAzureCredential
   // Optional API key (will be read from AZURE_API_KEY if not provided)
   apiKey?: string
}

export interface CompletionRequest {
   prompt?: string
   maxTokens?: number
   temperature?: number
   topP?: number
   // For chat-style usage, a messages array may be passed and will be forwarded to chat API
   messages?: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
}

export interface CompletionResponse {
   text: string
   raw: any
}

export class AzureOpenAIClient {
   private client: AzureOpenAI
   private deployment: string
   // cached function definitions registered via registerTools
   private registeredFunctions: any[] = []
   // stored tool call mode
   private toolCallMode?: any

   constructor(opts: AzureOpenAIClientOptions) {
      // Allow falling back to environment variables for convenience. Prefer
      // explicit constructor options, then env vars.
      const providedEndpoint = opts.endpoint ?? process.env.AZURE_API_URL
      let endpoint = providedEndpoint
      let deployment = opts.deployment
      const apiVersion = opts.apiVersion ?? process.env.AZURE_API_VERSION
      const apiKey = (opts as any).apiKey ?? process.env.AZURE_API_KEY

      if (!endpoint && !deployment) {
         // Nothing provided; we'll still try to surface a useful error below.
      }

      // If endpoint looks like a full URL that includes a deployments path,
      // try to extract the origin (endpoint) and deployment name.
      if (endpoint) {
         try {
            const u = new URL(endpoint)
            // Example path: /openai/deployments/gpt-5-nano/chat/completions
            const m = u.pathname.match(/\/deployments\/([^\/]+)/)
            if (m && !deployment) deployment = m[1]

            // Use the origin (scheme + host) as the endpoint the SDK expects.
            endpoint = `${u.protocol}//${u.host}`
         } catch (err) {
            // If parsing fails, just leave endpoint as-is and let the SDK
            // surface the error later.
         }
      }

      if (!endpoint)
         throw new Error(
            'AzureOpenAIClient: endpoint is required (or set AZURE_API_URL)'
         )
      if (!deployment)
         throw new Error(
            'AzureOpenAIClient: deployment is required (or include it in AZURE_API_URL)'
         )

      // If an API key is present, prefer API-key style construction (some
      // deployments use API-key auth). The upstream SDK may accept an
      // `apiKey` option; we cast to `any` to preserve compatibility while
      // keeping the default bearer-token flow unchanged.
      if (apiKey) {
         this.client = new AzureOpenAI({
            apiKey,
            deployment,
            apiVersion,
            endpoint,
            // allow running under jsdom/headless DOM for local CLI use
            dangerouslyAllowBrowser: true as any,
         } as any)
         this.deployment = deployment
         return
      }

      // Default to TokenCredential-based auth (DefaultAzureCredential if
      // none supplied). This is the existing behavior.
      const credential = opts.credential ?? new DefaultAzureCredential()

      // Create MSAL token provider for Azure OpenAI
      const scope = 'https://cognitiveservices.azure.com/.default'
      const azureADTokenProvider = getBearerTokenProvider(credential, scope)

      // AzureOpenAI is provided by the `openai` package and accepts azureADTokenProvider
      this.client = new AzureOpenAI({
         azureADTokenProvider,
         deployment,
         apiVersion,
         endpoint,
      })
      this.deployment = deployment
   }

   /**
    * Register tool definitions (OpenAI function schema compatible) so they
    * are included on subsequent chat completion requests.
    */
   async registerTools(toolDefs: any[], mode?: any): Promise<void> {
      if (!Array.isArray(toolDefs)) return
      const newOnes = toolDefs.filter(
         (t) => !this.registeredFunctions.some((r) => r.name === t.name)
      )
      // Map incoming ToolDef to OpenAI function shape if possible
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
      this.registeredFunctions.push(...mapped)
      this.toolCallMode = mode // Store the mode
      // Verbose log of registered functions when available
      try {
         const v = (this as any).verbose
         if (v) {
            // use console to avoid circular import of print helper
            console.info(
               '[azure] Registered functions:',
               JSON.stringify(mapped, null, 2)
            )
            if (mode) {
               console.info('[azure] Tool call mode:', mode)
            }
         }
      } catch (e) {
         /* ignore */
      }
   }

   /**
    * Create a text completion. If `messages` is provided, will call the chat completions API.
    */
   async createCompletion(req: CompletionRequest): Promise<CompletionResponse> {
      try {
         if (req.messages && req.messages.length > 0) {
            // Chat-style completion via the OpenAI Azure client
            const chatReq: any = {
               messages: req.messages,
               max_tokens: req.maxTokens,
               temperature: req.temperature,
               top_p: req.topP,
               model: '', // model may be empty when using deployment routing
            }
            if (
               this.registeredFunctions &&
               this.registeredFunctions.length > 0
            ) {
               // include functions for function-calling models
               chatReq.functions = this.registeredFunctions

               // Map tool call mode to OpenAI function_call parameter
               if (this.toolCallMode) {
                  const mapToOpenAIMode = (mode: any) => {
                     switch (mode) {
                        case 'auto':
                           return 'auto'
                        case 'none':
                           return 'none'
                        case 'required':
                           return 'auto' // OpenAI doesn't have direct "required", fallback to auto
                        case 'any':
                           return 'auto'
                        default:
                           if (
                              typeof mode === 'object' &&
                              mode.functions?.length === 1
                           ) {
                              return { name: mode.functions[0] }
                           }
                           return 'auto'
                     }
                  }
                  chatReq.function_call = mapToOpenAIMode(this.toolCallMode)
               }

               try {
                  if ((this as any).verbose) {
                     console.info(
                        '[azure] Sending functions with chat request:',
                        JSON.stringify(this.registeredFunctions, null, 2)
                     )
                     if (chatReq.function_call) {
                        console.info(
                           '[azure] Function call mode:',
                           chatReq.function_call
                        )
                     }
                  }
               } catch (e) {
                  /* ignore */
               }
            }
            const result = await this.client.chat.completions.create(
               chatReq as any
            )

            const first = result.choices?.[0] as any
            const text = first?.message?.content ?? first?.delta?.content ?? ''
            return { text, raw: result }
         }

         // Text completion
         const result = await this.client.completions.create({
            prompt: req.prompt,
            max_tokens: req.maxTokens,
            temperature: req.temperature,
            top_p: req.topP,
            model: '',
         } as any)

         const text = (result.choices?.[0] as any)?.text ?? ''
         return { text, raw: result }
      } catch (err: any) {
         const message = err?.message ?? String(err)
         const e = new Error(
            `AzureOpenAIClient.createCompletion failed: ${message}`
         )
         ;(e as any).original = err
         throw e
      }
   }
}

// Notes:
// - This file uses @azure/openai v1+ API surface where OpenAIClient exposes getCompletions/getChatCompletions.
// - For authentication, pass a TokenCredential (like DefaultAzureCredential) or set `credential` in options.
// - Keep the wrapper minimal; callers should handle streaming or more advanced features directly.
