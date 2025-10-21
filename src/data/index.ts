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

export async function getAllMessagesInThread(
   threadId: string
): Promise<Message[]> {
   const collection = await getMessageCollection()
   return collection.find({ threadId }).sort({ timestamp: 1 }).toArray()
}

export async function findAndUpdateMessageByTs(
   ts: string,
   newContent: string,
   rawEvent: any
) {
   const collection = await getMessageCollection()
   const result = await collection.findOneAndUpdate(
      { 'rawEvent.event.ts': ts },
      {
         $set: {
            'content': newContent,
            'metadata.lastEditEvent': rawEvent, // Store new event in metadata
            'processedBy': [], // Reset processedBy to allow reprocessing
         },
         $unset: {
            isProcessing: '',
            processingStartedAt: '',
         },
      },
      { returnDocument: 'after' }
   )
   return result.value
}

export async function unlockMessageByTs(ts: string) {
   const collection = await getMessageCollection()
   await collection.updateOne(
      { 'rawEvent.event.ts': ts },
      {
         $unset: {
            isProcessing: '',
            processingStartedAt: '',
         },
      }
   )
}

export async function getAndLockNextThreadForProcessing(): Promise<{
   threadId: string
   channelId: string
   lockedMessageId: ObjectId
} | null> {
   const collection = await getMessageCollection()

   const pipeline = [
      // Stage 1: Find all unprocessed user/tool messages for me
      {
         $match: {
            role: { $in: ['user', 'tool'] },
            processedBy: { $ne: 'ergo' },
         },
      },
      // Stage 2: Sort them to find the oldest unprocessed message first
      {
         $sort: {
            timestamp: 1,
         },
      },
      // Stage 3: Group by thread to get one candidate message per thread
      {
         $group: {
            _id: '$threadId',
            channelId: { $first: '$channelId' },
            unprocessedMessageTs: { $first: '$timestamp' },
         },
      },
      // Stage 4: Look up the parent message for each of these threads
      {
         $lookup: {
            from: 'messages',
            let: { thread_id: '$_id' },
            pipeline: [
               {
                  $match: {
                     $expr: {
                        $and: [
                           { $eq: ['$rawEvent.event.ts', '$$thread_id'] },
                           { $eq: ['$threadId', '$$thread_id'] },
                        ],
                     },
                  },
               },
            ],
            as: 'parentMessage',
         },
      },
      // Stage 5: Deconstruct the parent message array
      {
         $unwind: '$parentMessage',
      },
      // Stage 6: Filter out threads where the parent is already locked or in backoff
      {
         $match: {
            'parentMessage.isProcessing': { $ne: true },
            'parentMessage.backoffUntil': {
               $not: { $gt: new Date() },
            },
         },
      },
      // Stage 7: Sort the threads themselves to get the oldest one
      {
         $sort: {
            unprocessedMessageTs: 1,
         },
      },
      // Stage 8: Limit to the single next thread to process
      {
         $limit: 1,
      },
   ]

   const result = await collection.aggregate(pipeline).toArray()

   if (result.length > 0) {
      const thread = result[0]
      const threadId = thread._id

      // Atomically find and update the parent message to lock it
      const updateResult = await collection.findOneAndUpdate(
         { 'rawEvent.event.ts': threadId, 'threadId': threadId },
         { $set: { isProcessing: true, processingStartedAt: new Date() } },
         { returnDocument: 'after' }
      )

      if (updateResult.value) {
         return {
            threadId: threadId,
            channelId: thread.channelId,
            lockedMessageId: updateResult.value._id,
         }
      }
   }

   return null
}

export async function unlockThreadById(id: ObjectId) {
   const collection = await getMessageCollection()
   await collection.updateOne(
      { _id: id },
      {
         $unset: {
            isProcessing: '',
            processingStartedAt: '',
            backoffUntil: '',
         },
      }
   )
}

export async function setThreadBackoff(threadId: string, backoffUntil: Date) {
   const collection = await getMessageCollection()
   await collection.updateOne(
      { 'rawEvent.event.ts': threadId, 'threadId': threadId },
      {
         $set: {
            backoffUntil: backoffUntil,
         },
         $unset: {
            isProcessing: '',
            processingStartedAt: '',
         },
      }
   )
}

export async function getDbStartupScripts(): Promise<StartupScript[]> {
   const collection = await getStartupScriptCollection()
   return collection.find({}).toArray()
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
