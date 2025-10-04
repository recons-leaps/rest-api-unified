import Share from '../../../models/Share'
import ms from 'ms'
import bcrypt from 'bcryptjs'

export const definition = {
   name: 'update_share',
   description: 'Updates the properties of an existing file share.',
   parameters: {
      type: 'object',
      properties: {
         share_id: {
            type: 'string',
            description: 'The unique ID of the share to update.',
         },
         path: {
            type: 'string',
            description:
               'The local file path of the share to update. Used if share_id is not known.',
         },
         expires_in: {
            type: 'string',
            description: 'A new duration for which the link should be valid.',
         },
         password: {
            type: 'string',
            description:
               'A new password for the share. An empty string can be used to remove the password.',
         },
      },
      required: [],
   },
}

interface UpdateShareArgs {
   share_id?: string
   path?: string
   expires_in?: string
   password?: string
}

export async function update_share(args: UpdateShareArgs): Promise<string> {
   const { share_id, path, expires_in, password } = args

   if (!share_id && !path) {
      return 'Error: You must provide either a share_id or a path to identify the share to update.'
   }

   try {
      const query = share_id ? { shareId: share_id } : { localPath: path }
      const share = await Share.findOne(query)

      if (!share) {
         return `Error: Share not found.`
      }

      const updates: any = {}
      if (expires_in) {
         const expiresInMs = ms(expires_in as any)
         updates.expiresAt = new Date(Date.now() + expiresInMs)
      }

      if (password !== undefined) {
         if (password === '') {
            updates.passwordHash = undefined
         } else {
            updates.passwordHash = await bcrypt.hash(password, 10)
         }
      }

      await Share.updateOne({ _id: share._id }, { $set: updates })

      return `Share ${share.shareId} updated successfully.`
   } catch (error: any) {
      return `Error updating share: ${error.message}`
   }
}
