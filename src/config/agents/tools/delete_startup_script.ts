import { deleteScript } from '../../../utils/scriptManager'

export const definition = {
   name: 'delete_startup_script',
   description: 'Deletes a startup script definition from the database.',
   parameters: {
      type: 'object',
      properties: {
         name: {
            type: 'string',
            description: 'The unique name of the script to delete.',
         },
      },
      required: ['name'],
   },
}

export async function delete_startup_script({ name }: { name: string }) {
   try {
      return await deleteScript(name)
   } catch (error: any) {
      return `Error deleting script '${name}': ${error.message}`
   }
}
