import { Request, Response } from 'express'

let passwordPromise: ((password: string) => void) | null = null

export function waitForSudoPassword(): Promise<string> {
   return new Promise((resolve) => {
      passwordPromise = resolve
   })
}

export function handleSudoPassword(req: Request, res: Response) {
   const { password } = req.body

   if (password && passwordPromise) {
      passwordPromise(password)
      passwordPromise = null
      res.status(200).send('Password received.')
   } else {
      res.status(400).send('Password not received or no pending request.')
   }
}
