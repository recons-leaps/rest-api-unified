import { promises as fs } from 'fs'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

/**
 * Interpolates a string containing special directives.
 * @param text The string to interpolate.
 * @returns A Promise that resolves to the interpolated string.
 */
export async function interpolatePrompt(text: string): Promise<string> {
   const directiveRegex = /\{\{((?:env|file|exec):.+?)\}\}/g

   const promises = Array.from(text.matchAll(directiveRegex)).map((match) => {
      const fullDirective = match[0]
      const directiveContent = match[1]

      const firstColonIndex = directiveContent.indexOf(':')
      const directive = directiveContent.substring(0, firstColonIndex)
      const value = directiveContent.substring(firstColonIndex + 1)

      return (async () => {
         let replacement = ''
         switch (directive) {
            case 'env':
               replacement = process.env[value] || ''
               console.log(`[Interpolator] env:${value} = "${replacement}"`)
               break
            case 'file':
               try {
                  replacement = await fs.readFile(value, 'utf-8')
               } catch (error) {
                  console.error(
                     `Error reading file for directive {{file:${value}}}:`,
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

   return interpolatedText
}
