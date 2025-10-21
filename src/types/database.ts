import { ObjectId } from 'mongodb'

// User type capturing identity and role
export type UserType = 'assistant' | 'user' | 'system' | 'tool'

export interface SlackUser {
   userId: string
   teams: string[]
}

export interface User {
   id?: string // Optional DB id
   email?: string
   slack?: SlackUser
   discordUserId?: string // for future platform support
   type: UserType
   name?: string
}

// Supported platforms enumeration
export type Platform = 'slack' | 'discord' | 'microsoft-teams' | 'other'

// Define sender and recipient types for clarity in the Message interface
export type Sender = { type: 'assistant' } | User
export type Recipient = User

// Message type capturing flexible, multi-platform messaging data
export interface Message {
   id?: string // Optional DB id
   _id?: ObjectId
   isProcessing?: boolean
   processingStartedAt?: Date
   sender: Sender
   recipients: Recipient[]
   role: 'user' | 'assistant' | 'system' | 'tool'
   content: string
   timestamp: Date
   processedBy?: string[]
   rawEvent?: any // Original platform event JSON for audit
   platform: Platform
   platformData?: Record<string, any> // Parsed platform-specific details
   metadata?: Record<string, any> // Additional flags or properties
   threadId?: string
   channelId?: string
   blocks?: any
}

// Memory type for persistent agent context data managed independently
export interface Memory {
   id?: string // DB doc id
   userId?: string // Linked user id (optional)
   channelId?: string // Channel/conversation context (optional)
   threadId?: string // Thread context (optional)
   type?: string // Memory category/type
   key?: string // Unique key for this memory entry
   value: any // Arbitrary structured data
   createdAt: Date
   updatedAt?: Date
}

export interface StartupScript {
   _id?: ObjectId
   name: string
   command: string
   enabled: boolean
   pid?: number
   status?: 'running' | 'stopped' | 'error'
   stage?: 'pre-db' | 'post-db'
   persistent?: boolean
}

export interface Deployment {
   _id?: ObjectId
   name: string
   hostnames: string[]
   src: string
   status: 'disabled' | 'building' | 'starting' | 'running' | 'error'
   logs: string | null
   git: {
      repo: string
      stable: string
      release: string
      nightly: string
   }
   scripts: {
      build: string
      start: string
      test: string
   }
   target: {
      protocol: string
      host: string
      ports: {
         http: number
         https: number
      }
   }
}
