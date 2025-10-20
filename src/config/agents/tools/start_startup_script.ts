import { startScript } from '../../../utils/scriptManager'

export const definition = {
   name: 'start_startup_script',
   description: 'Starts a specified startup script.',
   parameters: {
      type: 'object',
      properties: {
         name: {
            type: 'string',
            description: 'The unique name of the script to start.',
         },
      },
      required: ['name'],
   },
}

export async function start_startup_script({ name }: { name: string }) {
   try {
      return await startScript(name)
   } catch (error: any) {
      return `Error starting script '${name}': ${error.message}`
   }
}
