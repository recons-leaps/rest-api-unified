import { connectToMongo, getDb, closeMongoConnection } from '../../src/data'
import { saveMessage } from '../../src/data'
import { Message } from '../../src/types/database'
import { config } from '../../src/config/config'

interface Test {
   name: string
   description: string
   run: () => Promise<boolean>
}

const databaseUpdateMessageTest: Test = {
   name: 'database-update-message',
   description: 'Tests updating an existing message in the database.',
   run: async () => {
      try {
         await connectToMongo()
         const db = getDb()
         const collection = db.collection<Message>(
            config.mongo.collections.messages
         )

         const testMessage: Message = {
            id: 'test-db-update-message-id',
            platform: 'slack',
            sender: {
               type: 'user',
               slack: { userId: 'U12345', teams: ['T12345'] },
            },
            recipients: [],
            role: 'user',
            content: 'Original database test message.',
            timestamp: new Date(),
            rawEvent: {},
            platformData: {},
            metadata: {},
         }

         await saveMessage(testMessage)

         const updatedMessage: Message = {
            ...testMessage,
            content: 'Updated database test message.',
         }

         await saveMessage(updatedMessage)

         const savedMessage = await collection.findOne({ id: testMessage.id })
         await collection.deleteOne({ id: testMessage.id })
         await closeMongoConnection()

         return (
            savedMessage !== null &&
            savedMessage.content === updatedMessage.content
         )
      } catch (error) {
         console.error('Database update message test failed:', error)
         await closeMongoConnection()
         return false
      }
   },
}

export default databaseUpdateMessageTest
