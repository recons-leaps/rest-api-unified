import { promises as fs } from 'fs'
import { exec } from 'child_process'
import { promisify } from 'util'
import * as path from 'path'
import { connectToMongo } from '../data'
import { DeploymentModel } from '../models/Deployment'
import Share from '../models/Share'
import { formatDistanceToNow } from 'date-fns'
import {
   getSlackChannelInfo,
   getSlackChannelMembers,
   getSlackUsersInfo,
   getSlackChannels,
} from './slack'
import { getToolDefinitions } from './toolRegistry'
import { Message } from '../types/database'
import { Db } from 'mongodb'
import { deployment } from '../config/config'
import { LogLevel, logMessage } from './logger'

const execAsync = promisify(exec)

const getActiveSharesSummary = async (db: Db): Promise<string> => {
   const shares = await db
      .collection('shares')
      .find({ expiresAt: { $gt: new Date() } })
      .sort({
         createdAt: -1,
      })
      .toArray()

   if (shares.length === 0) {
      return ''
   }

   const shareLines = shares.map((share) => {
      const expiresIn = formatDistanceToNow(share.expiresAt, {
         addSuffix: true,
      })
      const details = [
         `Expires ${expiresIn}`,
         share.passwordHash ? 'Password Protected' : '',
         share.oneTimeDownload ? 'One-Time Download' : '',
      ]
         .filter(Boolean)
         .join(', ')

      return `- \`${share.shareId}\`: ${share.localPath} (${details})`
   })

   return `\n\n**Active File Shares:**\n${shareLines.join('\n')}`
}

/**
 * Interpolates a string containing special directives.
 * @param text The string to interpolate.
 * @param msg The message context for slack-related directives.
 * @param db The database instance to use for queries.
 * @returns A Promise that resolves to the interpolated string.
 */
export async function interpolatePrompt(
   text: string,
   basePath: string,
   msg?: Message,
   db?: Db
): Promise<string> {
   const directiveRegex =
      /\{\{((?:env|file|exec|shares|tools|slack_context|api_endpoint):?.*?)\}\}/g

   const promises = Array.from(text.matchAll(directiveRegex)).map((match) => {
      const fullDirective = match[0]
      const directiveContent = match[1]

      const firstColonIndex = directiveContent.indexOf(':')
      const directive =
         firstColonIndex === -1
            ? directiveContent
            : directiveContent.substring(0, firstColonIndex)
      const value =
         firstColonIndex === -1
            ? ''
            : directiveContent.substring(firstColonIndex + 1)

      return (async () => {
         let replacement = ''
         switch (directive) {
            case 'env':
               replacement = process.env[value] || ''
               console.log(`[Interpolator] env:${value} = "${replacement}"`)
               break
            case 'file':
               try {
                  const filePath = path.resolve(basePath, value)
                  const fileContent = await fs.readFile(filePath, 'utf-8')
                  // Recursively interpolate the file content
                  replacement = await interpolatePrompt(
                     fileContent,
                     path.dirname(filePath),
                     msg,
                     db
                  )
               } catch (error) {
                  console.error(
                     `Error reading file for directive {{file:${value}}} at path ${path.resolve(
                        basePath,
                        value
                     )}:`,
                     error
                  )
                  replacement = `[Error reading file: ${value}]`
               }
               break
            case 'exec':
               try {
                  const { stdout } = await execAsync(value)
                  replacement = stdout.trim()
                  console.log(`[Interpolator] exec:${value} = "${replacement}"`)
               } catch (error) {
                  console.error(
                     `Error executing command for directive {{exec:${value}}}:`,
                     error
                  )
                  replacement = `[Error executing command: ${value}]`
               }
               break
            case 'shares':
               if (db) {
                  replacement = await getActiveSharesSummary(db)
               } else {
                  replacement = '[Database connection not available]'
               }
               break
            case 'tools':
               try {
                  const toolDefs = getToolDefinitions()
                  replacement = JSON.stringify(toolDefs, null, 2)
               } catch (error) {
                  console.error('Error getting tool definitions:', error)
                  replacement = '[Error getting tool definitions]'
               }
               break
            case 'deployments':
               try {
                  const deployments = await DeploymentModel.find()
                  replacement = JSON.stringify(deployments, null, 2)
               } catch (error) {
                  console.error('Error getting deployments:', error)
                  replacement = '[Error getting deployments]'
               }
               break
            case 'api_endpoint':
               replacement =
                  deployment?.endpoint || '[API endpoint not configured]'
               break
            case 'slack_context':
               if (msg?.channelId) {
                  const channelInfo = await getSlackChannelInfo(msg.channelId)
                  const memberIds = await getSlackChannelMembers(msg.channelId)
                  const members =
                     memberIds && memberIds.length > 0
                        ? await getSlackUsersInfo(memberIds)
                        : []
                  const allChannels = await getSlackChannels()

                  const contextParts = []
                  if (channelInfo) {
                     contextParts.push('**Current Channel:**')
                     contextParts.push(
                        `**Name:** #${channelInfo.name} (<#${msg.channelId}>)>`
                     )
                     if (channelInfo.topic) {
                        contextParts.push(`**Topic:** ${channelInfo.topic}`)
                     }
                     if (channelInfo.description) {
                        contextParts.push(
                           `**Description:** ${channelInfo.description}`
                        )
                     }
                  }

                  if (members && members.length > 0) {
                     const memberList = members
                        .map((m) => `  - ${m.real_name || m.name} (<@${m.id}>)`)
                        .join('\n')
                     contextParts.push(`\n**Members**\n${memberList}`)
                  }

                  if (allChannels && allChannels.length > 0) {
                     const channelList = allChannels
                        .map((c) => `#${c.name} (<#${c.id}>)`)
                        .join('\n')
                     contextParts.push(`\n**All Channels**\n${channelList}`)
                  }

                  replacement = contextParts.join('\n')
               } else {
                  replacement = '[No Slack context available]'
               }
               break
            default:
               replacement = fullDirective
         }
         return { fullDirective, replacement }
      })()
   })

   const results = await Promise.all(promises)
   let interpolatedText = text
   for (const { fullDirective, replacement } of results) {
      interpolatedText = interpolatedText.replace(fullDirective, replacement)
   }

   // logMessage(LogLevel.Debug, interpolatedText)
   return interpolatedText
}
