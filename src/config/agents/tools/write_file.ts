import { promises as fs } from 'fs'

export const definition = {
   name: 'write_file',
   description:
      'Writes content to a specified file, creating the file if it does not exist and overwriting it if it does.',
   parameters: {
      type: 'object',
      properties: {
         path: {
            type: 'string',
            description:
               'The relative or absolute path to the file to be written.',
         },
         content: {
            type: 'string',
            description: 'The content to write to the file.',
         },
         statusActivity: {
            type: 'string',
            description:
               'A user-facing message to announce the start of the file writing process.',
         },
         statusCompletion: {
            type: 'string',
            description:
               'A user-facing message to announce the completion of the file writing process.',
         },
      },
      required: ['path', 'content', 'statusActivity', 'statusCompletion'],
   },
}

export async function write_file({
   path,
   content,
}: {
   path: string
   content: string
}): Promise<string> {
   try {
      await fs.writeFile(path, content, { encoding: 'utf8' })
      return `Successfully wrote to file: ${path}`
   } catch (error: any) {
      return `Error writing to file: ${error.message}`
   }
}
