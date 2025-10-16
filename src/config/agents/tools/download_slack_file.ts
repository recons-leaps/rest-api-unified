import { WebClient } from '@slack/web-api'
import fs from 'fs'
import axios from 'axios'
import { logMessage, LogLevel } from '../../../utils/logger'
import { slackClient } from '../../../utils/slack'

/**
 * The JSON schema definition for the download_slack_file tool.
 * This is used by the AI model to understand how to call the tool.
 */
export const definition = {
   name: 'download_slack_file',
   description: 'Downloads a file from Slack to a specified local path.',
   parameters: {
      type: 'object',
      properties: {
         fileId: {
            type: 'string',
            description: 'The ID of the Slack file to download.',
         },
         outputPath: {
            type: 'string',
            description: 'The local path where the file should be saved.',
         },
      },
      required: ['fileId', 'outputPath'],
   },
}

/**
 * Downloads a file from Slack.
 * @param args The arguments for the tool.
 * @returns A string indicating success or failure.
 */
export async function download_slack_file({
   fileId,
   outputPath,
}: {
   fileId: string
   outputPath: string
}): Promise<string> {
   try {
      const fileInfo = await slackClient.files.info({
         file: fileId,
      })

      if (
         !fileInfo.ok ||
         !fileInfo.file ||
         !fileInfo.file.url_private_download
      ) {
         const errorMessage = `Failed to get file info from Slack: ${fileInfo.error}`
         logMessage(LogLevel.Error, errorMessage)
         return `Failed to download file: ${fileInfo.error}`
      }

      const downloadUrl = fileInfo.file.url_private_download

      const response = await axios({
         method: 'get',
         url: downloadUrl,
         responseType: 'stream',
         headers: {
            Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`,
         },
      })

      const writer = fs.createWriteStream(outputPath)
      response.data.pipe(writer)

      return new Promise((resolve, reject) => {
         writer.on('finish', () => {
            logMessage(LogLevel.Info, `File downloaded to ${outputPath}`)
            const fileExtension = outputPath.split('.').pop()?.toLowerCase()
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
                  const fileContent = fs.readFileSync(outputPath, 'utf-8')
                  resolve(
                     `File downloaded successfully. Content:\\n\`\`\`\\n${fileContent}\\n\`\`\``
                  )
               } catch (readError) {
                  logMessage(
                     LogLevel.Error,
                     `Error reading downloaded text file ${outputPath}`,
                     readError
                  )
                  resolve(
                     `File downloaded successfully to ${outputPath}, but could not read its content.`
                  )
               }
            } else {
               resolve(`File downloaded successfully to ${outputPath}.`)
            }
         })
         writer.on('error', (err) => {
            logMessage(LogLevel.Error, 'Error writing file to disk', err)
            reject(`Failed to write file to disk: ${err.message}`)
         })
      })
   } catch (error) {
      const errorMessage = 'Error downloading file from Slack'
      logMessage(LogLevel.Error, errorMessage, error)
      if (error instanceof Error) {
         return `${errorMessage}: ${error.message}`
      }
      return `An unknown error occurred while downloading the file from Slack.`
   }
}
