import { connectToMongo, getDb, closeMongoConnection } from '../../src/data'
import { saveMessage } from '../../src/data'
import { Message } from '../../src/types/database'
import { config } from '../../src/config/config'

interface Test {
   name: string
   description: string
   run: () => Promise<boolean>
}

const databaseSaveNewMessageTest: Test = {
   name: 'database-save-new-message',
   description: 'Tests saving a new message to the database.',
   run: async () => {
      try {
         await connectToMongo()
         const db = getDb()
         const collection = db.collection<Message>(
            config.mongo.collections.messages
         )

         const testMessage: Message = {
            id: 'test-db-message-id',
            platform: 'slack',
            sender: {
               type: 'user',
               slack: { userId: 'U12345', teams: ['T12345'] },
            },
            recipients: [],
            role: 'user',
            content: 'Database test message.',
            timestamp: new Date(),
            rawEvent: {},
            platformData: {},
            metadata: {},
         }

         await saveMessage(testMessage)

         const savedMessage = await collection.findOne({ id: testMessage.id })
         await collection.deleteOne({ id: testMessage.id })
         await closeMongoConnection()

         return (
            savedMessage !== null &&
            savedMessage.content === testMessage.content
         )
      } catch (error) {
         console.error('Database save new message test failed:', error)
         await closeMongoConnection()
         return false
      }
   },
}

export default databaseSaveNewMessageTest
