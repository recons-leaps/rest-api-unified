import express from 'express'
import { handleSudoPassword } from './sudo'

const router = express.Router()

router.post('/sudo', handleSudoPassword)

export default router
