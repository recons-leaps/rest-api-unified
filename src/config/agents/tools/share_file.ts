import Share from '../../../models/Share'
import { nanoid } from 'nanoid'
import path from 'path'
import ms from 'ms'
import bcrypt from 'bcryptjs'
import { getBaseUrl } from '../../../utils/url'

export const definition = {
   name: 'share_file',
   description:
      'Creates a secure, temporary, and shareable link for a file on the local system.',
   parameters: {
      type: 'object',
      properties: {
         path: {
            type: 'string',
            description:
               'The absolute or relative path to the file to be shared.',
         },
         expires_in: {
            type: 'string',
            description:
               "The duration for which the link should be valid (e.g., '15m', '1h', '7d'). Defaults to 24 hours.",
         },
         one_time_download: {
            type: 'boolean',
            description:
               'If true, the link will be invalidated after the first successful download. Defaults to false.',
         },
         password: {
            type: 'string',
            description: 'An optional password to protect the file share.',
         },
      },
      required: ['path'],
   },
}

interface ShareFileArgs {
   path: string
   expires_in?: string
   one_time_download?: boolean
   password?: string
}

export async function share_file({
   path: localPath,
   expires_in = '24h',
   one_time_download = false,
   password,
}: ShareFileArgs): Promise<string> {
   if (!localPath) {
      return 'Error: The "path" argument is required for the share_file tool. Please provide the path to the file you want to share.'
   }
   const absolutePath = path.resolve(localPath)
   const shareId = nanoid(10)
   const expiresInMs = ms(expires_in as any)
   const expiresAt = new Date(Date.now() + expiresInMs)

   const newShare = new Share({
      shareId,
      localPath: absolutePath,
      expiresAt,
      oneTimeDownload: one_time_download,
      passwordHash: password ? await bcrypt.hash(password, 10) : undefined,
   })

   await newShare.save()

   const baseUrl = getBaseUrl()
   const shareUrl = `${baseUrl}/s/${shareId}`

   return `File shared successfully. The link is: ${shareUrl}`
}
