import { createScript } from '../../../utils/scriptManager'

export const definition = {
   name: 'create_startup_script',
   description: 'Creates a new startup script definition in the database.',
   parameters: {
      type: 'object',
      properties: {
         name: {
            type: 'string',
            description: 'A unique name for the new script.',
         },
         command: {
            type: 'string',
            description: 'The shell command to be executed.',
         },
         enabled: {
            type: 'boolean',
            description: 'Whether the script should be enabled by default.',
         },
      },
      required: ['name', 'command', 'enabled'],
   },
}

export async function create_startup_script({
   name,
   command,
   enabled,
}: {
   name: string
   command: string
   enabled: boolean
}) {
   try {
      return await createScript(name, command, enabled)
   } catch (error: any) {
      return `Error creating script '${name}': ${error.message}`
   }
}
