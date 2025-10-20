import { restartScript } from '../../../utils/scriptManager'

export const definition = {
   name: 'restart_startup_script',
   description: 'Restarts a specified startup script.',
   parameters: {
      type: 'object',
      properties: {
         name: {
            type: 'string',
            description: 'The unique name of the script to restart.',
         },
      },
      required: ['name'],
   },
}

export async function restart_startup_script({ name }: { name: string }) {
   try {
      return await restartScript(name)
   } catch (error: any) {
      return `Error restarting script '${name}': ${error.message}`
   }
}
