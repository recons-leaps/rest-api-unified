import { MongoClient, Db, Collection, ObjectId } from 'mongodb'
import { config } from '../config/config'
import { Message, Memory, User, StartupScript } from '../types/database'

let client: MongoClient | null = null
let db: Db | null = null

export async function connectToMongo() {
   if (db) return db
   client = new MongoClient(config.mongoUri)
   await client.connect()
   db = client.db()
   return db
}

export function getDb(): Db {
   if (!db) {
      throw new Error('Database not connected. Call connectToMongo first.')
   }
   return db
}

export async function closeMongoConnection() {
   if (client) {
      await client.close()
      client = null
      db = null
   }
}

export async function getMessageCollection(): Promise<Collection<Message>> {
   const database = await connectToMongo()
   return database.collection<Message>('messages')
}

export async function getMemoryCollection(): Promise<Collection<Memory>> {
   const database = await connectToMongo()
   return database.collection<Memory>('memories')
}

export async function getUserCollection(): Promise<Collection<User>> {
   const database = await connectToMongo()
   return database.collection<User>('users')
}

export async function getStartupScriptCollection(): Promise<
   Collection<StartupScript>
> {
   const database = await connectToMongo()
   return database.collection<StartupScript>('startup_scripts')
}

// Example: insert or update a message document
export async function saveMessage(message: Message) {
   const collection = await getMessageCollection()
   const { _id, ...messageToSave } = message as any

   if (_id) {
      await collection.updateOne(
         { _id: new ObjectId(_id) },
         { $set: messageToSave },
         { upsert: true }
      )
      return _id
   } else {
      const result = await collection.insertOne(messageToSave)
      return result.insertedId
   }
}

// Example: fetch messages by channel
export async function getMessagesByChannel(
   channelId: string
): Promise<Message[]> {
   const collection = await getMessageCollection()
   return collection.find({ channelId }).toArray()
}

export async function saveUser(user: User) {
   const collection = await getUserCollection()
   const result = await collection.updateOne(
      { email: user.email },
      { $set: user },
      { upsert: true }
   )
   return result.upsertedId
}

export async function prepopulateDatabase() {
   const db = await connectToMongo()
   const usersCollection = db.collection<User>('users')

   await usersCollection.updateOne(
      { email: 'tj@tjcoder.com' },
      {
         $set: {
            email: 'tj@tjcoder.com',
            slack: {
               userId: 'U088DSKB9NJ',
               teams: ['T08999XM3LY'],
            },
            name: 'TJ Maghni',
            type: 'user',
         },
      },
      { upsert: true }
   )

   await usersCollection.updateOne(
      { 'slack.userId': 'U09HC5YSMK7' },
      {
         $set: {
            slack: {
               userId: 'U09HC5YSMK7',
               teams: ['T08999XM3LY'],
            },
            name: 'Ergo',
            type: 'assistant',
         },
      },
      { upsert: true }
   )

   console.log('Prepopulated users TJ and Ergo into database')
}

export async function getUnprocessedMessagesBySender(
   senderSlackId: string,
   processorName: string
): Promise<Message[]> {
   const database = await connectToMongo()
   const collection = database.collection<Message>('messages')
   return collection
      .find({
         'sender.slack': senderSlackId,
         '$or': [
            { processedBy: { $exists: false } },
            { processedBy: { $not: { $elemMatch: { $eq: processorName } } } },
         ],
      })
      .toArray()
}

export async function getAndMarkNextUnprocessedMessage(
   senderSlackId: string,
   processorName: string
): Promise<Message | null> {
   const database = await connectToMongo()
   const collection = database.collection<Message>('messages')
   const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)

   const query = {
      'sender.slack': senderSlackId,
      '$and': [
         {
            $or: [
               { processedBy: { $exists: false } },
               {
                  processedBy: {
                     $not: { $elemMatch: { $eq: processorName } },
                  },
               },
            ],
         },
         {
            $or: [
               { isProcessing: { $ne: true } },
               { processingStartedAt: { $lt: fiveMinutesAgo } }, // Re-process if stuck for 5+ mins
            ],
         },
      ],
   }

   const update = {
      $set: { isProcessing: true, processingStartedAt: new Date() },
   }

   const result = await collection.findOneAndUpdate(query, update, {
      sort: { timestamp: 1 }, // Process the oldest message first
      returnDocument: 'after',
   })

   return result.value
}

export async function getLastMessagesBySender(
   senderSlackId: string,
   limit = 100,
   threadId?: string
): Promise<Message[]> {
   const database = await connectToMongo()
   const collection = database.collection<Message>('messages')
   const query: any = {}
   if (threadId) {
      query.threadId = threadId
   } else {
      // If there's no threadId, we'll just get the last messages from this sender
      query['sender.slack'] = senderSlackId
   }
   return collection.find(query).sort({ timestamp: -1 }).limit(limit).toArray()
}

export async function getAndMarkNextUnprocessedAgentMessage(
   senderSlackId: string | null,
   processorName: string,
   agentBotUserId: string,
   agentTeamId: string
): Promise<Message | null> {
   const database = await connectToMongo()
   const collection = database.collection<Message>('messages')
   const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)

   const senderOrRecipientConditions: any[] = [
      {
         recipients: {
            $elemMatch: {
               'slack': agentBotUserId,
               'platformData.team': agentTeamId,
            },
         },
      },
      // Condition to capture general user messages in channels where the bot is active
      {
         'role': 'user',
         'platform': 'slack',
         'rawEvent.event.channel_type': 'channel',
         'rawEvent.event.team': agentTeamId,
         'rawEvent.event.user': { $ne: agentBotUserId },
      },
   ]

   if (senderSlackId) {
      senderOrRecipientConditions.unshift({ 'sender.slack': senderSlackId })
   }

   const query = {
      $and: [
         { $or: senderOrRecipientConditions },
         {
            $or: [
               { processedBy: { $exists: false } },
               {
                  processedBy: {
                     $not: { $elemMatch: { $eq: processorName } },
                  },
               },
            ],
         },
         {
            $or: [
               { isProcessing: { $ne: true } },
               { processingStartedAt: { $lt: fiveMinutesAgo } }, // Re-process if stuck for 5+ mins
            ],
         },
      ],
   }

   const update = {
      $set: { isProcessing: true, processingStartedAt: new Date() },
   }

   const result = await collection.findOneAndUpdate(query, update, {
      sort: { timestamp: 1 }, // Process the oldest message first
      returnDocument: 'after',
   })

   return result.value
}

export async function getUnprocessedAgentMessages(
   senderSlackId: string | null,
   processorName: string,
   agentBotUserId: string,
   agentTeamId: string
): Promise<Message[]> {
   const database = await connectToMongo()
   const collection = database.collection<Message>('messages')
   const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)

   const senderOrRecipientConditions: any[] = [
      {
         recipients: {
            $elemMatch: {
               'slack': agentBotUserId,
               'platformData.team': agentTeamId,
            },
         },
      },
      // Condition to capture general user messages in channels where the bot is active
      {
         'role': 'user',
         'platform': 'slack',
         'rawEvent.event.channel_type': 'channel',
         'rawEvent.event.team': agentTeamId,
         'rawEvent.event.user': { $ne: agentBotUserId },
      },
   ]

   if (senderSlackId) {
      senderOrRecipientConditions.unshift({ 'sender.slack': senderSlackId })
   }

   const query = {
      $and: [
         { $or: senderOrRecipientConditions },
         {
            $or: [
               { processedBy: { $exists: false } },
               {
                  processedBy: {
                     $not: { $elemMatch: { $eq: processorName } },
                  },
               },
            ],
         },
         {
            $or: [
               { isProcessing: { $ne: true } },
               { processingStartedAt: { $lt: fiveMinutesAgo } }, // Re-process if stuck for 5+ mins
            ],
         },
      ],
   }

   return collection.find(query).sort({ timestamp: 1 }).toArray()
}

export async function getAllStartupScripts(): Promise<StartupScript[]> {
   const collection = await getStartupScriptCollection()
   const startupScriptsDb = await collection.find({}).toArray()
   const configScripts = config?.startupScripts || []

   const configScriptNames = new Set(configScripts.map((script) => script.name))

   const combinedScripts = [
      ...configScripts,
      ...startupScriptsDb.filter(
         (script) => !configScriptNames.has(script.name)
      ),
   ]

   return combinedScripts
}

export async function getStartupScript(
   name: string
): Promise<StartupScript | null> {
   const collection = await getStartupScriptCollection()
   return collection.findOne({ name })
}

export async function saveStartupScript(
   script: StartupScript
): Promise<ObjectId> {
   const collection = await getStartupScriptCollection()
   const { _id, ...scriptToSave } = script as any

   if (_id) {
      await collection.updateOne(
         { _id: new ObjectId(_id) },
         { $set: scriptToSave },
         { upsert: true }
      )
      return _id
   } else {
      const result = await collection.insertOne(scriptToSave)
      return result.insertedId
   }
}

export async function deleteStartupScript(name: string): Promise<boolean> {
   const collection = await getStartupScriptCollection()
   const result = await collection.deleteOne({ name })
   return result.deletedCount === 1
}

export { config }
export * from '../types/database'
export * from './index'
