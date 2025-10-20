import { stopScript } from '../../../utils/scriptManager'

export const definition = {
   name: 'stop_startup_script',
   description: 'Stops a specified running startup script.',
   parameters: {
      type: 'object',
      properties: {
         name: {
            type: 'string',
            description: 'The unique name of the script to stop.',
         },
      },
      required: ['name'],
   },
}

export async function stop_startup_script({ name }: { name: string }) {
   try {
      return await stopScript(name)
   } catch (error: any) {
      return `Error stopping script '${name}': ${error.message}`
   }
}
