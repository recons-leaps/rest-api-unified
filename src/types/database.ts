// User type capturing identity and role
export type UserType = 'assistant' | 'user'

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

// Message type capturing flexible, multi-platform messaging data
export interface Message {
   id?: string // DB document id
   platform: Platform // Source platform
   messageId?: string // Platform message id
   threadId?: string // Thread/conversation id
   channelId?: string // Channel/conversation id
   sender: User // Message sender
   recipients: User[] // One or more recipients
   role: UserType // Role for LLM context: 'assistant' | 'user'
   content: string // Message content text
   timestamp: Date // When message was sent
   rawEvent?: any // Original platform event JSON for audit
   platformData?: Record<string, any> // Parsed platform-specific details
   metadata?: Record<string, any> // Additional flags or properties
   processedBy?: string[] // List of model/agent names that have processed this message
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
