import {
   connectToMongo,
   getMessageCollection,
   getMemoryCollection,
} from './index'
import { User, UserType } from '../types/database'

const USERS_COLLECTION = 'users'

const tjUser: User = {
   email: 'tj@tjcoder.com',
   slack: {
      userId: 'U088DSKB9NJ',
      teams: ['T08999XM3LY'],
   },
   name: 'TJ Maghni',
   type: 'user',
}

const ergoUser: User = {
   slack: {
      userId: 'U09HC5YSsMK7',
      teams: ['T08999XM3LY'],
   },
   email: 'ergo@tjcoder.com',
   name: 'Ergo',
   type: 'assistant',
}

export async function getErgoUser() {
   const db = await connectToMongo()
   const usersCollection = db.collection<User>(USERS_COLLECTION)
   const ergoUser = await usersCollection.findOne({
      'slack.userId': 'U09HC5YSsMK7',
   })
   return ergoUser
}

export async function prepopulateDatabase() {
   const db = await connectToMongo()
   const usersCollection = db.collection<User>(USERS_COLLECTION)

   await usersCollection.updateOne(
      { email: tjUser.email },
      { $set: tjUser },
      { upsert: true }
   )

   const existingErgoUser = await getErgoUser()
   if (!existingErgoUser) {
      try {
         await usersCollection.updateOne(
            { 'slack.userId': ergoUser.slack?.userId },
            { $set: ergoUser },
            { upsert: true }
         )
      } catch (error) {
         if (
            error &&
            typeof error === 'object' &&
            'code' in error &&
            (error as { code?: number }).code === 11000 // MongoDB duplicate key error code
         ) {
            // Silently ignore duplicate key error
         } else {
            throw error
         }
      }
   }

   console.log('Prepopulated users TJ and Ergo into database')
}
