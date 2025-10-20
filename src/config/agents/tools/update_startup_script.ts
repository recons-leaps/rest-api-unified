import { updateScript } from '../../../utils/scriptManager'

export const definition = {
   name: 'update_startup_script',
   description:
      "Modifies an existing startup script's command or enabled status.",
   parameters: {
      type: 'object',
      properties: {
         name: {
            type: 'string',
            description: 'The name of the script to update.',
         },
         new_command: {
            type: 'string',
            description: 'The new shell command for the script.',
         },
         new_enabled: {
            type: 'boolean',
            description: 'The new enabled status for the script.',
         },
      },
      required: ['name'],
   },
}

export async function update_startup_script({
   name,
   new_command,
   new_enabled,
}: {
   name: string
   new_command?: string
   new_enabled?: boolean
}) {
   try {
      return await updateScript(name, new_command, new_enabled)
   } catch (error: any) {
      return `Error updating script '${name}': ${error.message}`
   }
}
