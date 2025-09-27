import { MongoClient, Db, Collection } from 'mongodb'
import { config } from '../config/config'
import { Message, Memory } from '../types/database'

let client: MongoClient | null = null
let db: Db | null = null

export async function connectToMongo() {
   if (db) return db
   client = new MongoClient(config.mongoUri)
   await client.connect()
   db = client.db()
   return db
}

export async function getMessageCollection(): Promise<Collection<Message>> {
   const database = await connectToMongo()
   return database.collection<Message>('messages')
}

export async function getMemoryCollection(): Promise<Collection<Memory>> {
   const database = await connectToMongo()
   return database.collection<Memory>('memories')
}

// Example: insert a message document
export async function saveMessage(message: Message) {
   const collection = await getMessageCollection()
   const result = await collection.insertOne(message)
   return result.insertedId
}

// Example: fetch messages by channel
export async function getMessagesByChannel(
   channelId: string
): Promise<Message[]> {
   const collection = await getMessageCollection()
   return collection.find({ channelId }).toArray()
}
