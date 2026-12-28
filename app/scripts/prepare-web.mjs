// 웹 화면(server/public)을 앱에 넣을 www 폴더로 복사하고, 서버 주소를 env.js 에 적는다.
// 사용법: CHEWROCK_API_URL=https://내-서버.up.railway.app npm run sync
import { cpSync, rmSync, writeFileSync } from 'fs'
import { dirname, join, relative, sep } from 'path'
import { fileURLToPath } from 'url'

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(appDir, '..', 'server', 'public')
const dest = join(appDir, 'www')

// 앱에 넣지 않을 것: 화면에서 쓰지 않는 이미지 폴더, macOS 잡파일
const EXCLUDE = ['images', join('00.images', 'archive_nabi')]

const apiUrl = (process.env.CHEWROCK_API_URL || '').replace(/\/+$/, '')
if (!apiUrl) {
  console.error('CHEWROCK_API_URL 이 비어 있어요. 앱이 접속할 서버 주소를 넣어주세요.')
  console.error('예: CHEWROCK_API_URL=https://chewrock.up.railway.app npm run sync')
  process.exit(1)
}
if (!/^https?:\/\/[^/]+$/.test(apiUrl)) {
  console.error(`서버 주소 형식이 이상해요: ${apiUrl} (예: https://chewrock.up.railway.app)`)
  process.exit(1)
}
if (apiUrl.startsWith('http://')) {
  console.warn('⚠️  http 주소예요. 같은 Wi-Fi 에서 테스트할 때만 쓰고, 출시용은 https 주소를 쓰세요.')
}

rmSync(dest, { recursive: true, force: true })
cpSync(src, dest, {
  recursive: true,
  filter: (path) => {
    const rel = relative(src, path)
    if (path.endsWith('.DS_Store')) return false
    return !EXCLUDE.some(ex => rel === ex || rel.startsWith(ex + sep))
  },
})

writeFileSync(join(dest, 'env.js'), `// prepare-web.mjs 가 만든 파일 (직접 수정하지 마세요)
window.CHEWROCK_API_BASE = ${JSON.stringify(apiUrl)}
window.CHEWROCK_IS_APP = true
window.apiUrl = function (path) { return (window.CHEWROCK_API_BASE || '') + path }
// 앱에서 열렸을 때 <html class="is-app"> → app.css 의 전체 화면 규칙이 적용됨
if (window.CHEWROCK_IS_APP) document.documentElement.classList.add('is-app')
`)

console.log(`✅ www 준비 완료 (서버 주소: ${apiUrl})`)
