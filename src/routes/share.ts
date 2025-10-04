import { Router, Request, Response } from 'express'
import Share from '../models/Share'
import fs from 'fs'

const router = Router()

const renderPasswordPage = (res: Response, shareId: string, error?: string) => {
   res.status(401).send(`
        <html>
            <head><title>Password Required</title></head>
            <body>
                <h1>Password Required</h1>
                <p>This file is password protected.</p>
                ${error ? `<p style="color:red;">${error}</p>` : ''}
                <form action="/s/${shareId}" method="post">
                    <input type="password" name="password" placeholder="Enter password" required>
                    <button type="submit">Download</button>
                </form>
            </body>
        </html>
    `)
}

// GET route: Initial access attempt
router.get('/s/:shareId', async (req: Request, res: Response) => {
   try {
      const { shareId } = req.params
      const share = await Share.findOne({ shareId })

      if (!share) {
         return res.status(404).send('File not found.')
      }

      if (share.expiresAt < new Date()) {
         await Share.deleteOne({ _id: share._id })
         return res.status(410).send('This link has expired.')
      }

      if (share.oneTimeDownload && share.downloadCount > 0) {
         return res.status(410).send('This link has already been used.')
      }

      if (share.passwordHash) {
         return renderPasswordPage(res, shareId)
      }

      // Proceed with download
      share.downloadCount++
      await share.save()

      res.download(share.localPath, async (err) => {
         if (!err && share.oneTimeDownload) {
            await Share.deleteOne({ _id: share._id })
         }
      })
   } catch (error) {
      console.error('Download error:', error)
      res.status(500).send('Internal server error.')
   }
})

// POST route: Password submission
router.post('/s/:shareId', async (req: Request, res: Response) => {
   try {
      const { shareId } = req.params
      const { password } = req.body
      const share = await Share.findOne({ shareId })

      if (!share || !share.passwordHash) {
         return res
            .status(404)
            .send('File not found or not password protected.')
      }

      if (share.expiresAt < new Date()) {
         await Share.deleteOne({ _id: share._id })
         return res.status(410).send('This link has expired.')
      }

      const isMatch = await share.comparePassword(password)
      if (!isMatch) {
         return renderPasswordPage(res, shareId, 'Invalid password.')
      }

      // Proceed with download
      share.downloadCount++
      await share.save()

      res.download(share.localPath, async (err) => {
         if (!err && share.oneTimeDownload) {
            await Share.deleteOne({ _id: share._id })
         }
      })
   } catch (error) {
      console.error('Download error:', error)
      res.status(500).send('Internal server error.')
   }
})

export default router
