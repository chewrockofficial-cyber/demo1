import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

export const IS_PROD = process.env.NODE_ENV === 'production'
export const PORT = Number(process.env.PORT) || 3000

// 로그인 토큰 서명 키. 실서비스에서는 반드시 환경변수로 넣어야 함.
// 개발 중에는 편의상 기본값을 쓰지만, production 에서 빠져 있으면 서버를 띄우지 않는다.
if (IS_PROD && !process.env.JWT_SECRET) {
  console.error('JWT_SECRET 환경변수가 없습니다. production 에서는 필수입니다.')
  process.exit(1)
}
export const JWT_SECRET = process.env.JWT_SECRET || 'chewrock-dev-only-secret'

export const DB_PATH = process.env.DB_PATH || join(__dirname, 'db.sqlite')

// 기록에 올린 사진/영상이 저장되는 폴더 (나중에 S3 같은 파일 저장소로 옮길 예정)
export const UPLOAD_DIR = process.env.UPLOAD_DIR || join(__dirname, 'uploads')
export const MAX_MEDIA_PER_RECORD = 20
export const MAX_MEDIA_BYTES = 200 * 1024 * 1024 // 파일 1개당 200MB (영상 고려)

// 나비 성장 / 쵸크 보상 규칙 (record.html 에 있던 규칙을 서버로 옮김)
export const NABI_MAX_STAGE = 5
export const RECORD_MILESTONES = [5, 10, 20] // 누적 기록 수가 이 값이 되면 쵸크 +1
export const TIME_ZONE = 'Asia/Seoul'
export const RECORD_MAX_DAYS_AGO = 30 // 기록 날짜는 오늘부터 30일 전까지만 (미래 날짜는 안 됨)
