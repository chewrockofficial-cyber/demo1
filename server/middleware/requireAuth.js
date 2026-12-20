import jwt from 'jsonwebtoken'
import { JWT_SECRET } from '../config.js'

// 요청 헤더의 로그인 토큰(Authorization: Bearer ...)을 확인하고 req.userId 를 채운다.
export default function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ')
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: '로그인이 필요해요.' })
  try {
    const { userId } = jwt.verify(token, JWT_SECRET)
    const user = req.app.locals.db.prepare('SELECT id FROM users WHERE id = ?').get(userId)
    if (!user) return res.status(401).json({ error: '계정을 찾을 수 없어요.' })
    req.userId = user.id
    next()
  } catch {
    res.status(401).json({ error: '로그인이 만료됐어요. 다시 로그인해주세요.' })
  }
}
