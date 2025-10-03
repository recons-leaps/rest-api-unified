import { WebClient } from '@slack/web-api'
import { config } from '../../../config/config'

// TODO: Replace with the correct path to the Slack bot token from your config
const slackClient = new WebClient(process.env.SLACK_TOKEN || '')

/**
 * The JSON schema definition for the schedule_slack_reminder tool.
 * This is used by the AI model to understand how to call the tool.
 */
export const definition = {
   name: 'schedule_slack_reminder',
   description: 'Schedules a reminder for a user in Slack.',
   parameters: {
      type: 'object',
      properties: {
         text: {
            type: 'string',
            description: 'The text of the reminder.',
         },
         time: {
            type: 'string',
            description:
               'A natural language string describing when the reminder should be sent (e.g., "in 1 hour", "at 3pm tomorrow").',
         },
         user: {
            type: 'string',
            description:
               'The Slack user ID of the person to send the reminder to (e.g., "U088DSKB9NJ").',
         },
         statusActivity: {
            type: 'string',
            description:
               'A brief, user-facing message describing what action is being taken. (e.g., "Scheduling your reminder...")',
         },
         statusCompletion: {
            type: 'string',
            description:
               'A brief, user-facing message describing the result of the action. (e.g., "I have scheduled your reminder.")',
         },
      },
      required: ['text', 'time', 'user', 'statusActivity', 'statusCompletion'],
   },
}

interface ScheduleSlackReminderArgs {
   text: string
   time: string
   user: string
}

/**
 * Schedules a reminder in Slack.
 * @param args The arguments for the tool.
 * @returns A string indicating the result of the operation.
 */
export async function schedule_slack_reminder({
   text,
   time,
   user,
}: ScheduleSlackReminderArgs): Promise<string> {
   try {
      const response = await slackClient.reminders.add({
         text,
         time,
         user,
      })

      if (response.ok) {
         return `Successfully scheduled reminder: "${text}" for ${time}.`
      } else {
         return `Failed to schedule reminder. Slack API error: ${response.error}`
      }
   } catch (error: any) {
      return `Error scheduling reminder: ${error.message}`
   }
}
