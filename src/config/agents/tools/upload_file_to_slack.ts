import { WebClient } from '@slack/web-api'
import fs from 'fs'
import { logMessage, LogLevel } from '../../../utils/logger'
import { slackClient } from '../../../utils/slack'

/**
 * The JSON schema definition for the upload_file_to_slack tool.
 * This is used by the AI model to understand how to call the tool.
 */
export const definition = {
   name: 'upload_file_to_slack',
   description: 'Uploads a file to a specified Slack channel.',
   parameters: {
      type: 'object',
      properties: {
         channelId: {
            type: 'string',
            description: 'The ID of the Slack channel to upload the file to.',
         },
         filePath: {
            type: 'string',
            description: 'The local path to the file to upload.',
         },
         title: {
            type: 'string',
            description: 'The title of the file.',
         },
         initialComment: {
            type: 'string',
            description: 'An optional initial comment to post with the file.',
         },
      },
      required: ['channelId', 'filePath', 'title'],
   },
}

/**
 * Uploads a file to a Slack channel.
 * @param args The arguments for the tool.
 * @returns A string indicating success or failure.
 */
export async function upload_file_to_slack({
   channelId,
   filePath,
   title,
   initialComment,
}: {
   channelId: string
   filePath: string
   title: string
   initialComment?: string
}): Promise<string> {
   try {
      if (!fs.existsSync(filePath)) {
         return `Error: File not found at ${filePath}`
      }

      const result = await slackClient.files.uploadV2({
         channel_id: channelId,
         file: fs.createReadStream(filePath),
         title: title,
         initial_comment: initialComment,
         filename: filePath.split('/').pop(),
      })

      if (result.ok) {
         logMessage(
            LogLevel.Info,
            `File uploaded to Slack channel ${channelId}`
         )
         const fileExtension = filePath.split('.').pop()?.toLowerCase()
         const textFileExtensions = [
            'txt',
            'js',
            'ts',
            'json',
            'md',
            'py',
            'html',
            'css',
            'sh',
            'xml',
            'yaml',
            'yml',
            'log',
         ]

         if (fileExtension && textFileExtensions.includes(fileExtension)) {
            try {
               const fileContent = fs.readFileSync(filePath, 'utf-8')
               return `File uploaded successfully. Content:\n\`\`\`\n${fileContent}\n\`\`\``
            } catch (readError) {
               logMessage(
                  LogLevel.Error,
                  `Error reading uploaded text file ${filePath}`,
                  readError
               )
               return `File uploaded successfully to Slack, but could not read its content.`
            }
         } else {
            return `File uploaded successfully to ${filePath}.`
         }
      } else {
         const errorMessage = `Slack API error uploading file: ${result.error}`
         logMessage(LogLevel.Error, errorMessage)
         return `Failed to upload file: ${result.error}`
      }
   } catch (error) {
      const errorMessage = 'Error uploading file to Slack'
      logMessage(LogLevel.Error, errorMessage, error)
      if (error instanceof Error) {
         return `${errorMessage}: ${error.message}`
      }
      return `An unknown error occurred while uploading the file to Slack.`
   }
}
