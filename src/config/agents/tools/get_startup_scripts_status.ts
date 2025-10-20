import { getScriptsStatus } from '../../../utils/scriptManager'

export const definition = {
   name: 'get_startup_scripts_status',
   description:
      'Retrieves the current status (name, command, enabled, pid, status) of all registered startup scripts.',
   parameters: {
      type: 'object',
      properties: {},
      required: [],
   },
}

export async function get_startup_scripts_status() {
   try {
      const status = await getScriptsStatus()
      return JSON.stringify(status, null, 2)
   } catch (error: any) {
      return `Error getting startup script status: ${error.message}`
   }
}

